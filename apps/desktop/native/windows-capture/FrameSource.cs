using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading;
using System.Threading.Tasks;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using Windows.Graphics.DirectX.Direct3D11;
using Windows.Graphics.Imaging;

namespace Luxy.WindowsCapture
{
    // The capture item comes from the trusted process and is never replaced.
    internal sealed class FrameSource : IDisposable
    {
        [ComImport, Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356"),
         InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ICaptureItemInterop
        {
            void CreateForWindow(IntPtr window, ref Guid iid, out IntPtr item);
            void CreateForMonitor(IntPtr monitor, ref Guid iid, out IntPtr item);
        }

        [DllImport("d3d11.dll")]
        private static extern int D3D11CreateDevice(IntPtr adapter, int driverType, IntPtr software,
            uint flags, IntPtr levels, uint count, uint sdkVersion,
            out IntPtr device, out int featureLevel, out IntPtr immediateContext);

        [DllImport("d3d11.dll")]
        private static extern int CreateDirect3D11DeviceFromDXGIDevice(IntPtr dxgi, out IntPtr device);

        private readonly GraphicsCaptureItem item;
        private readonly bool systemBorder;
        private readonly IDirect3DDevice device;
        private Direct3D11CaptureFramePool pool;
        private readonly AutoResetEvent arrived = new AutoResetEvent(false);
        private bool doubleBuffered;
        private GraphicsCaptureSession session;
        private long lastFrameTicks = -1;
        internal long FrameTimeMicroseconds { get { return lastFrameTicks / 10; } }
        private volatile bool lost;
        internal const int MaxWidth = 1920, MaxHeight = 1080;

        private FrameSource(GraphicsCaptureItem chosen, bool systemBorder)
        {
            item = chosen;
            this.systemBorder = systemBorder;
            item.Closed += delegate { lost = true; };
            device = CreateDevice();
        }

        private static IDirect3DDevice CreateDevice()
        {
            IntPtr native = IntPtr.Zero, context = IntPtr.Zero, dxgi = IntPtr.Zero, wrapped = IntPtr.Zero;
            var dxgiId = new Guid("54EC77FA-1377-44E6-8C32-88FD5F44C84C");
            try
            {
                int level;
                // Hardware first, then Windows' software D3D11 implementation.
                int hr = D3D11CreateDevice(IntPtr.Zero, 1, IntPtr.Zero, 0x20,
                    IntPtr.Zero, 0, 7, out native, out level, out context);
                if (hr < 0)
                    Marshal.ThrowExceptionForHR(D3D11CreateDevice(IntPtr.Zero, 5, IntPtr.Zero, 0x20,
                        IntPtr.Zero, 0, 7, out native, out level, out context));
                Marshal.ThrowExceptionForHR(Marshal.QueryInterface(native, ref dxgiId, out dxgi));
                Marshal.ThrowExceptionForHR(CreateDirect3D11DeviceFromDXGIDevice(dxgi, out wrapped));
                return (IDirect3DDevice)Marshal.GetObjectForIUnknown(wrapped);
            }
            finally
            {
                if (wrapped != IntPtr.Zero) Marshal.Release(wrapped);
                if (dxgi != IntPtr.Zero) Marshal.Release(dxgi);
                if (context != IntPtr.Zero) Marshal.Release(context);
                if (native != IntPtr.Zero) Marshal.Release(native);
            }
        }

        internal static FrameSource ForMonitor(IntPtr monitor, bool systemBorder)
        {
            if (monitor == IntPtr.Zero || !GraphicsCaptureSession.IsSupported()) throw new CaptureFailure(5);
            IntPtr value;
            var iid = new Guid("79C3F95B-31F7-4EC2-A464-632EF5D30760");
            var factory = (ICaptureItemInterop)WindowsRuntimeMarshal.GetActivationFactory(typeof(GraphicsCaptureItem));
            factory.CreateForMonitor(monitor, ref iid, out value);
            return FromItem(value, systemBorder);
        }

#if CAPTURE_TEST
        internal Windows.Graphics.SizeInt32 TestSize { get { return item.Size; } }
        internal GraphicsCaptureSession TestSession { get { return session; } }

        internal static FrameSource ForOwnWindow(IntPtr hwnd) { return ForWindow(hwnd); }
#endif

        internal static FrameSource ForWindow(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero || !GraphicsCaptureSession.IsSupported()) throw new CaptureFailure(5);
            IntPtr value;
            var iid = new Guid("79C3F95B-31F7-4EC2-A464-632EF5D30760");
            var factory = (ICaptureItemInterop)WindowsRuntimeMarshal.GetActivationFactory(typeof(GraphicsCaptureItem));
            factory.CreateForWindow(hwnd, ref iid, out value);
            return FromItem(value, true);
        }

        // una instantánea de la isla usa el borde normal de Windows y el tamaño del propio elemento.
        internal byte[] ReadWindow(Action validate, out int width, out int height)
        {
            var size = item.Size;
            return Read(size.Width, size.Height, validate, out width, out height);
        }

        private static FrameSource FromItem(IntPtr value, bool systemBorder)
        {
            if (value == IntPtr.Zero) throw new CaptureFailure(5);
            try { return new FrameSource((GraphicsCaptureItem)Marshal.GetObjectForIUnknown(value), systemBorder); }
            finally { Marshal.Release(value); }
        }

        internal byte[] Read(int expectedWidth, int expectedHeight, Action validate, out int width, out int height, SharedFrames shared = null)
        {
            validate();
            var size = item.Size;
            if (lost || size.Width != expectedWidth || size.Height != expectedHeight) throw new CaptureFailure(3);
            if (size.Width < 1 || size.Height < 1 || size.Width > 16384 || size.Height > 16384 ||
                (long)size.Width * size.Height > 36L * 1024 * 1024) throw new CaptureFailure(5);
            bool recheck = session == null;
            if (session == null)
            {
                doubleBuffered = shared != null && size.Width <= MaxWidth && size.Height <= MaxHeight;
                pool = Direct3D11CaptureFramePool.CreateFreeThreaded(device, DirectXPixelFormat.B8G8R8A8UIntNormalized,
                    doubleBuffered ? 2 : 1, size);
                pool.FrameArrived += FrameArrived;
                session = pool.CreateCaptureSession(item);
                // 24H2+ exposes the minimum spacing between WGC updates. A short
                // interval lets a 144 Hz compositor service a 60 Hz video sender.
                // Reflection keeps the binary loadable on 23H2 and older WinMDs.
                var interval = typeof(GraphicsCaptureSession).GetProperty("MinUpdateInterval");
                if (interval != null)
                {
                    try { interval.SetValue(session, TimeSpan.FromMilliseconds(1), null); }
                    catch (System.Reflection.TargetInvocationException) { }
                    catch (NotSupportedException) { }
                }
                if (systemBorder) session.StartCapture();
                else BorderlessCapture.Start(session);
            }
            var clock = Stopwatch.StartNew();
            bool waitForUpdate = doubleBuffered;
            while (clock.ElapsedMilliseconds < 2900)
            {
                // The first check above precedes the read; repeat after opening, waiting or retrying.
                if (recheck) validate();
                recheck = true;
                if (lost) throw new CaptureFailure(3);
                // Keep WGC's newest frame queued while Chromium still owns every slot.
                // The final repaint of a now-static desktop must reach the next free slot.
                if (lastFrameTicks >= 0 && shared != null && !shared.Disabled && shared.AllInUse)
                {
                    validate();
                    if (lost) throw new CaptureFailure(3);
                    width = height = 0;
                    return null;
                }
                using (var frame = LatestFrame())
                {
                    if (frame == null && lastFrameTicks >= 0)
                    {
                        if (waitForUpdate)
                        {
                            waitForUpdate = false;
                            if (arrived.WaitOne(4)) continue;
                        }
                        // WGC can stay silent on a static screen. No pixel bytes are cached or replayed.
                        // This signal is valid only for this item after a complete frame.
                        validate();
                        if (lost) throw new CaptureFailure(3);
                        width = height = 0;
                        return null;
                    }
                    if (frame != null)
                    {
                        if (frame.ContentSize.Width != size.Width || frame.ContentSize.Height != size.Height)
                            throw new CaptureFailure(3);
                        long renderedAt = frame.SystemRelativeTime.Ticks;
                        if (renderedAt <= lastFrameTicks) continue;
                        if (shared != null)
                        {
                            bool full;
                            if (shared.TryCopy(frame.Surface, size.Width, size.Height, clock, validate, out full))
                            {
                                validate();
                                if (lost) throw new CaptureFailure(3);
                                lastFrameTicks = renderedAt;
                                width = size.Width; height = size.Height;
                                return new byte[0]; // the wire response contains the slot and its handle
                            }
                            if (full)
                            {
                                validate();
                                if (lost) throw new CaptureFailure(3);
                                width = height = 0;
                                return null;
                            }
                        }
                        using (var bitmap = CopySurface(frame.Surface, clock, validate))
                        {
                            if (bitmap.PixelWidth != size.Width || bitmap.PixelHeight != size.Height)
                                throw new CaptureFailure(3);
                            byte[] result = CopyRgba(bitmap, out width, out height);
                            validate();
                            if (lost) throw new CaptureFailure(3);
                            lastFrameTicks = renderedAt;
                            return result;
                        }
                    }
                }
                arrived.WaitOne(10);
            }
            throw new CaptureFailure(5);
        }

        private void FrameArrived(Direct3D11CaptureFramePool sender, object args)
        {
            try { arrived.Set(); } catch (ObjectDisposedException) { }
        }

        private Direct3D11CaptureFrame LatestFrame()
        {
            var first = pool.TryGetNextFrame();
            if (first == null || !doubleBuffered) return first;
            var next = pool.TryGetNextFrame();
            if (next == null) return first;
            first.Dispose();
            return next;
        }

        private static SoftwareBitmap CopySurface(IDirect3DSurface surface, Stopwatch clock, Action validate)
        {
            var operation = SoftwareBitmap.CreateCopyFromSurfaceAsync(surface);
            try
            {
                if (operation.Status == Windows.Foundation.AsyncStatus.Started)
                {
                    // Wait until the GPU signals completion, while continuing to revalidate a stalled copy.
                    var copied = new TaskCompletionSource<bool>();
                    operation.Completed = delegate { copied.TrySetResult(true); };
                    WaitForCopy(copied.Task, clock, validate);
                }
                return operation.GetResults();
            }
            finally
            {
                if (operation.Status == Windows.Foundation.AsyncStatus.Started) operation.Cancel();
                else operation.Close();
            }
        }

        internal static void WaitForCopy(Task completion, Stopwatch clock, Action validate)
        {
            do
            {
                if (clock.ElapsedMilliseconds >= 2900) throw new CaptureFailure(5);
                validate();
            } while (!completion.Wait(5));
        }

        [ComImport, Guid("5B0D3235-4DBA-4D44-865E-8F1D0E4FD04D"),
         InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMemoryBufferByteAccess
        {
            void GetBuffer(out IntPtr bytes, out uint capacity);
        }

        private static byte[] CopyRgba(SoftwareBitmap bitmap, out int width, out int height)
        {
            if (bitmap.BitmapPixelFormat != BitmapPixelFormat.Bgra8) throw new CaptureFailure(5);
            int sourceWidth = bitmap.PixelWidth, sourceHeight = bitmap.PixelHeight;
            double ratio = Math.Min(1, Math.Min((double)MaxWidth / sourceWidth, (double)MaxHeight / sourceHeight));
            width = Math.Max(1, (int)(sourceWidth * ratio));
            height = Math.Max(1, (int)(sourceHeight * ratio));
            var result = new byte[checked(width * height * 4)];
            using (var buffer = bitmap.LockBuffer(BitmapBufferAccessMode.Read))
            using (var reference = buffer.CreateReference())
            {
                IntPtr bytes;
                uint capacity;
                ((IMemoryBufferByteAccess)reference).GetBuffer(out bytes, out capacity);
                var plane = buffer.GetPlaneDescription(0);
                long last = (long)plane.StartIndex + (long)(sourceHeight - 1) * plane.Stride + sourceWidth * 4;
                if (bytes == IntPtr.Zero || plane.StartIndex < 0 || plane.Stride < (long)sourceWidth * 4 ||
                    plane.Width < sourceWidth || plane.Height < sourceHeight || last > capacity)
                    throw new CaptureFailure(5);
                var row = new byte[checked(sourceWidth * 4)];
                var sourceColumns = new int[width];
                for (int x = 0; x < width; ++x)
                    sourceColumns[x] = checked(x * sourceWidth) / width * 4;
                for (int y = 0; y < height; ++y)
                {
                    int sourceY = (int)((long)y * sourceHeight / height);
                    Marshal.Copy(IntPtr.Add(bytes, checked(plane.StartIndex + sourceY * plane.Stride)), row, 0, row.Length);
                    for (int x = 0; x < width; ++x)
                    {
                        int src = sourceColumns[x];
                        int dest = (y * width + x) * 4;
                        result[dest] = row[src + 2]; result[dest + 1] = row[src + 1];
                        result[dest + 2] = row[src]; result[dest + 3] = 255;
                    }
                }
            }
            return result;
        }

        public void Dispose()
        {
            try { if (session != null) session.Dispose(); }
            finally
            {
                try { if (pool != null) { pool.FrameArrived -= FrameArrived; pool.Dispose(); } }
                finally { arrived.Dispose(); device.Dispose(); }
            }
        }
    }
}
