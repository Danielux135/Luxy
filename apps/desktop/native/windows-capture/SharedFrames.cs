using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using Windows.Graphics.DirectX.Direct3D11;

namespace Luxy.WindowsCapture
{
    // The helper exposes only immutable copies of the approved capture item. The three
    // textures may be reused only when Electron has released its last GPU reference.
    internal sealed class SharedFrames : IDisposable
    {
        [ComImport, Guid("A9B3D012-3DF2-4EE3-B8D1-8695F457D3C1"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ISurfaceAccess { void GetInterface(ref Guid iid, out IntPtr texture); }

        [StructLayout(LayoutKind.Sequential)]
        private struct TextureDesc
        {
            public uint Width, Height, MipLevels, ArraySize, Format, SampleCount, SampleQuality;
            public uint Usage, BindFlags, CpuAccessFlags, MiscFlags;
        }

        // Slots are from the Windows SDK COM ABI (d3d11.h, dxgi1_2.h).
        private delegate void GetInterfacePointer(IntPtr self, out IntPtr value);
        private delegate void GetDescription(IntPtr self, out TextureDesc desc);
        private delegate int CreateTexture(IntPtr self, ref TextureDesc desc, IntPtr data, out IntPtr texture);
        private delegate int CreateHandle(IntPtr self, IntPtr security, uint access, IntPtr name, out IntPtr handle);
        private delegate void Copy(IntPtr self, IntPtr target, IntPtr source);
        private delegate int SignalAfterCopy(IntPtr self, IntPtr signal);
        [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
        private static T Method<T>(IntPtr self, int slot) where T : class
        {
            var entry = Marshal.ReadIntPtr(Marshal.ReadIntPtr(self), checked(slot * IntPtr.Size));
            return (T)(object)Marshal.GetDelegateForFunctionPointer(entry, typeof(T));
        }

        internal const int Count = 3;
        private readonly IntPtr[] textures = new IntPtr[Count], handles = new IntPtr[Count];
        private readonly int[] busy = new int[Count];
        private IntPtr device, context, dxgiDevice;
        private readonly AutoResetEvent copied = new AutoResetEvent(false);
        private Copy copy;
        private SignalAfterCopy signal;
        internal int LastSlot { get; private set; }
        internal IntPtr LastHandle { get { return handles[LastSlot]; } }
        internal bool Disabled { get; private set; }
        internal bool AllInUse
        {
            get
            {
                for (int i = 0; i < Count; ++i)
                    if (Volatile.Read(ref busy[i]) == 0) return false;
                return true;
            }
        }

        // Returning false means use the existing pixel path. No capture API or desktop
        // guard is changed when the adapter does not support shared textures.
        internal bool TryCopy(IDirect3DSurface surface, int width, int height, Stopwatch timer, Action validate, out bool full)
        {
            full = false;
            if (Disabled || width > 1920 || height > 1080) return false;
            int slot = 0;
            while (slot < Count && Interlocked.CompareExchange(ref busy[slot], 1, 0) != 0) slot++;
            if (slot == Count) { full = true; return false; }
            IntPtr source = IntPtr.Zero;
            try
            {
                var iid = new Guid("6F15AAF2-D208-4E89-9AB4-489535D34F9C"); // ID3D11Texture2D
                ((ISurfaceAccess)surface).GetInterface(ref iid, out source);
                if (device == IntPtr.Zero)
                {
                    Method<GetInterfacePointer>(source, 3)(source, out device);
                    Method<GetInterfacePointer>(device, 40)(device, out context);
                    var dxgiId = new Guid("05008617-FBFD-4051-A790-144884B4F6A9"); // IDXGIDevice2
                    Marshal.ThrowExceptionForHR(Marshal.QueryInterface(device, ref dxgiId, out dxgiDevice));
                    copy = Method<Copy>(context, 47);
                    signal = Method<SignalAfterCopy>(dxgiDevice, 16);
                }
                if (textures[slot] == IntPtr.Zero)
                {
                    TextureDesc desc;
                    Method<GetDescription>(source, 10)(source, out desc);
                    if (desc.Width != width || desc.Height != height || desc.Format != 87 ||
                        desc.SampleCount != 1 || desc.ArraySize != 1 || desc.MipLevels != 1)
                        throw new NotSupportedException();
                    desc.BindFlags = 0x28; // SHADER_RESOURCE | RENDER_TARGET
                    desc.Usage = 0; desc.CpuAccessFlags = 0;
                    desc.MiscFlags = 0x802; // SHARED_NTHANDLE | SHARED
                    Marshal.ThrowExceptionForHR(Method<CreateTexture>(device, 5)(device, ref desc, IntPtr.Zero, out textures[slot]));
                    var resourceId = new Guid("30961379-4609-4A41-998E-54FE567EE0C1");
                    IntPtr resource;
                    Marshal.ThrowExceptionForHR(Marshal.QueryInterface(textures[slot], ref resourceId, out resource));
                    try
                    {
                        Marshal.ThrowExceptionForHR(Method<CreateHandle>(resource, 13)(resource, IntPtr.Zero, 0x80000001, IntPtr.Zero, out handles[slot]));
                    }
                    finally { Marshal.Release(resource); }
                }
                copy(context, textures[slot], source);
                // EnqueueSetEvent flushes pending rendering and wakes immediately on completion.
                // The bounded wait also rechecks the desktop if a driver stalls.
                Marshal.ThrowExceptionForHR(signal(dxgiDevice, copied.SafeWaitHandle.DangerousGetHandle()));
                while (!copied.WaitOne(5))
                {
                    validate();
                    if (timer.ElapsedMilliseconds >= 2900) throw new CaptureFailure(5);
                }
                LastSlot = slot;
                return true;
            }
            catch (COMException) { Disabled = true; }
            catch (NotSupportedException) { Disabled = true; }
            finally { if (source != IntPtr.Zero) Marshal.Release(source); }
            Release(slot);
            return false;
        }

        internal void Release(int slot) { Interlocked.Exchange(ref busy[slot], 0); }

        public void Dispose()
        {
            for (int i = 0; i < Count; ++i)
            {
                if (handles[i] != IntPtr.Zero) CloseHandle(handles[i]);
                if (textures[i] != IntPtr.Zero) Marshal.Release(textures[i]);
            }
            copied.Dispose();
            if (dxgiDevice != IntPtr.Zero) Marshal.Release(dxgiDevice);
            if (context != IntPtr.Zero) Marshal.Release(context);
            if (device != IntPtr.Zero) Marshal.Release(device);
        }
    }
}
