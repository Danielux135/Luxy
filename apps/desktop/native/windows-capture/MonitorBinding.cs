using System;
using System.Runtime.InteropServices;

namespace Luxy.WindowsCapture
{
    internal sealed class CaptureFailure : Exception
    {
        internal readonly int Code;
        internal CaptureFailure(int code) { Code = code; }
    }

    internal sealed class MonitorBinding
    {
        [StructLayout(LayoutKind.Sequential)]
        private struct Rect { internal int Left, Top, Right, Bottom; }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct MonitorInfo
        {
            internal int Size;
            internal Rect Monitor, Work;
            internal uint Flags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] internal string Device;
        }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct DeviceInfo
        {
            internal int Size;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] internal string Name;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] internal string Description;
            internal uint Flags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] internal string Id;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] internal string Key;
        }

        private delegate bool MonitorEnum(IntPtr handle, IntPtr dc, IntPtr rect, IntPtr data);
        [DllImport("user32.dll")] private static extern bool EnumDisplayMonitors(
            IntPtr dc, IntPtr clip, MonitorEnum callback, IntPtr data);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool GetMonitorInfo(IntPtr handle, ref MonitorInfo info);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool EnumDisplayDevices(string device, uint index, ref DeviceInfo info, uint flags);
        [DllImport("user32.dll")] internal static extern bool SetProcessDpiAwarenessContext(IntPtr context);

        internal readonly int Width, Height;
        internal readonly IntPtr Handle;
        private readonly int x, y;
        private readonly string device, attachment;

        private MonitorBinding(int x, int y, int width, int height, IntPtr handle, string device, string attachment)
        {
            this.x = x; this.y = y; Width = width; Height = height; Handle = handle;
            this.device = device; this.attachment = attachment;
        }

        private static string MonitorIdentity(string device)
        {
            string identity = null;
            for (uint index = 0; index < 64; ++index)
            {
                var info = new DeviceInfo { Size = Marshal.SizeOf(typeof(DeviceInfo)) };
                // EDD_GET_DEVICE_INTERFACE_NAME returns the monitor interface instance.
                if (!EnumDisplayDevices(device, index, ref info, 1)) return identity;
                if ((info.Flags & 1) == 0) continue;
                if (identity != null || String.IsNullOrWhiteSpace(info.Id)) throw new CaptureFailure(3);
                identity = info.Id;
            }
            throw new CaptureFailure(3);
        }

        internal static MonitorBinding Resolve(int x, int y, int width, int height)
        {
            MonitorBinding found = null;
            bool problem = false;
            // Exceptions must never leave a native enumeration callback.
            MonitorEnum callback = delegate(IntPtr handle, IntPtr dc, IntPtr rect, IntPtr data)
            {
                try
                {
                    var info = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
                    if (!GetMonitorInfo(handle, ref info)) throw new CaptureFailure(3);
                    var bounds = info.Monitor;
                    if (bounds.Left == x && bounds.Top == y &&
                        (long)bounds.Right - bounds.Left == width && (long)bounds.Bottom - bounds.Top == height)
                    {
                        if (found != null || String.IsNullOrWhiteSpace(info.Device)) throw new CaptureFailure(3);
                        var identity = MonitorIdentity(info.Device);
                        if (identity == null) throw new CaptureFailure(3);
                        found = new MonitorBinding(x, y, width, height, handle, info.Device, identity);
                    }
                    return true;
                }
                catch { problem = true; return false; }
            };
            if (!EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, callback, IntPtr.Zero) || problem || found == null)
                throw new CaptureFailure(3);
            return found;
        }

        internal void Validate()
        {
            DesktopGuard.Validate();
            var now = Resolve(x, y, Width, Height);
            if (now.Handle != Handle || !String.Equals(device, now.device, StringComparison.OrdinalIgnoreCase) ||
                !String.Equals(attachment, now.attachment, StringComparison.OrdinalIgnoreCase))
                throw new CaptureFailure(3);
        }
    }

    internal static class DesktopGuard
    {
        [DllImport("user32.dll")] private static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
        [DllImport("user32.dll")] private static extern bool CloseDesktop(IntPtr handle);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool GetUserObjectInformation(IntPtr handle, int index,
            System.Text.StringBuilder output, uint size, out uint needed);
        [DllImport("wtsapi32.dll", CharSet = CharSet.Unicode)]
        private static extern bool WTSQuerySessionInformation(IntPtr server, int session, int infoClass,
            out IntPtr buffer, out uint bytes);
        [DllImport("wtsapi32.dll")] private static extern void WTSFreeMemory(IntPtr buffer);
        [DllImport("kernel32.dll")] private static extern uint GetCurrentProcessId();
        [DllImport("kernel32.dll")] private static extern bool ProcessIdToSessionId(uint process, out uint sessionId);

        internal static bool IsUnlockedSession(int level, int observed, int state, int flags, int own)
        {
            return level == 1 && own > 0 && observed == own && state == 0 && flags == 1;
        }

        internal static bool IsStandardDesktop(string name)
        {
            return String.Equals(name, "Default", StringComparison.OrdinalIgnoreCase);
        }

        internal static void Validate()
        {
            uint sessionId;
            if (!ProcessIdToSessionId(GetCurrentProcessId(), out sessionId) || sessionId == 0) throw new CaptureFailure(4);
            IntPtr buffer; uint bytes;
            // Native x64 WTSINFOEXW: Level DWORD, aligned union at 8. Level 1 begins
            // with SessionId, SessionState, SessionFlags. Fail closed if layout or state is unknown.
            if (!WTSQuerySessionInformation(IntPtr.Zero, checked((int)sessionId), 25, out buffer, out bytes))
                throw new CaptureFailure(4);
            try
            {
                if (buffer == IntPtr.Zero || bytes < 20 || !IsUnlockedSession(Marshal.ReadInt32(buffer, 0),
                    Marshal.ReadInt32(buffer, 8), Marshal.ReadInt32(buffer, 12), Marshal.ReadInt32(buffer, 16),
                    (int)sessionId)) throw new CaptureFailure(4);
            }
            finally { WTSFreeMemory(buffer); }
            var desk = OpenInputDesktop(0, false, 1); // DESKTOP_READOBJECTS, never switch desktops.
            if (desk == IntPtr.Zero) throw new CaptureFailure(4);
            try
            {
                var name = new System.Text.StringBuilder(64); uint size;
                if (!GetUserObjectInformation(desk, 2, name, 128, out size) || size > 128 ||
                    !IsStandardDesktop(name.ToString()))
                    throw new CaptureFailure(4);
            }
            finally { CloseDesktop(desk); }
        }
    }
}
