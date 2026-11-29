using System;
using System.Diagnostics;
using System.Globalization;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Automation;

namespace Luxy.WindowsCapture
{
    internal sealed class IslandWindow
    {
        [StructLayout(LayoutKind.Sequential)]
        private struct Rect { internal int Left, Top, Right, Bottom; }
        [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr window, uint flags);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out Rect rect);
        [DllImport("user32.dll")] private static extern bool GetWindowDisplayAffinity(IntPtr window, out uint affinity);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder value, int count);
        [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr window, int key, out int result, int size);

        internal readonly IntPtr Handle;
        // UI Automation representa un HWND con sus 32 bits inferiores, incluso en un proceso x64.
        private int AutomationHandle { get { return unchecked((int)Handle.ToInt64()); } }
        private readonly int host, pid;
        private readonly long started;
        private string focusId, application;

        private IslandWindow(int host, IntPtr window, int pid, long started, string focusId)
        {
            this.host = host; Handle = window; this.pid = pid; this.started = started; this.focusId = focusId;
        }

        internal static IslandWindow Bind(int host, IntPtr expected)
        {
            IntPtr window = GetForegroundWindow();
            uint pid;
            if (window != expected || window == IntPtr.Zero || GetWindowThreadProcessId(window, out pid) == 0 || pid == 0) throw new CaptureFailure(30);
            using (var process = Process.GetProcessById(checked((int)pid)))
            {
                var target = new IslandWindow(host, window, process.Id, process.StartTime.ToFileTimeUtc(), "");
                target.Validate();
                var focus = AutomationElement.FocusedElement;
                if (focus != null && target.Owns(focus))
                {
                    target.GuardElement(focus);
                    var id = focus.GetRuntimeId();
                    if (id != null && id.Length <= 32)
                        target.focusId = String.Join(",", id.Select(x => x.ToString(CultureInfo.InvariantCulture)));
                }
                if (GetForegroundWindow() != window) throw new CaptureFailure(30);
                return target;
            }
        }

        internal static IslandWindow FromArguments(string[] args, int host)
        {
            long hwnd, started; int pid;
            if (args.Length != 6 || !Int64.TryParse(args[2], NumberStyles.None, CultureInfo.InvariantCulture, out hwnd) ||
                !Int32.TryParse(args[3], NumberStyles.None, CultureInfo.InvariantCulture, out pid) ||
                !Int64.TryParse(args[4], NumberStyles.None, CultureInfo.InvariantCulture, out started) ||
                hwnd <= 0 || pid <= 0 || started <= 0 || args[5].Length > 384) throw new CaptureFailure(2);
            return new IslandWindow(host, new IntPtr(hwnd), pid, started, args[5]);
        }

        internal object Describe()
        {
            Rect rect;
            if (!GetWindowRect(Handle, out rect) || rect.Right <= rect.Left || rect.Bottom <= rect.Top) throw new CaptureFailure(30);
            return new { hwnd = Handle.ToInt64().ToString(CultureInfo.InvariantCulture), pid = pid,
                started = started.ToString(CultureInfo.InvariantCulture), app = application, focus = focusId,
                point = new { x = (int)(((long)rect.Left + rect.Right) / 2), y = (int)(((long)rect.Top + rect.Bottom) / 2) } };
        }

        internal void Validate()
        {
            DesktopGuard.Validate();
            uint actual, affinity; int cloaked;
            if (GetWindowThreadProcessId(Handle, out actual) == 0 || actual != pid || pid == host ||
                GetAncestor(Handle, 2) != Handle || !IsWindowVisible(Handle) || IsIconic(Handle) ||
                DwmGetWindowAttribute(Handle, 14, out cloaked, sizeof(int)) != 0 || cloaked != 0 ||
                (GetWindowDisplayAffinity(Handle, out affinity) && affinity != 0)) throw new CaptureFailure(30);
            using (var process = Process.GetProcessById(pid))
            {
                if (process.StartTime.ToFileTimeUtc() != started) throw new CaptureFailure(30);
                application = process.ProcessName;
            }
            var className = new StringBuilder(256);
            if (GetClassName(Handle, className, className.Capacity) == 0) throw new CaptureFailure(30);
            switch (className.ToString()) {
                case "Progman": case "WorkerW": case "Shell_TrayWnd": case "Shell_SecondaryTrayWnd":
                case "MultitaskingViewFrame": throw new CaptureFailure(30);
            }
            switch (application.ToLowerInvariant()) {
                case "luxy": case "electron": case "lockapp": case "logonui": case "credentialuibroker": case "consent":
                case "windows security": case "sechealthui": case "windows-capture": throw new CaptureFailure(30);
            }
        }

        private bool Owns(AutomationElement element)
        {
            for (int depth = 0; element != null && depth < 64; depth++)
            {
                if (element.Current.NativeWindowHandle == AutomationHandle) return true;
                element = TreeWalker.RawViewWalker.GetParent(element);
            }
            return false;
        }

        private void GuardElement(AutomationElement element)
        {
            for (int depth = 0; element != null && depth < 64; depth++)
            {
                if (element.Current.IsPassword) throw new CaptureFailure(31);
                if (element.Current.NativeWindowHandle == AutomationHandle) return;
                element = TreeWalker.RawViewWalker.GetParent(element);
            }
            throw new CaptureFailure(30);
        }

        // una contraseña de la ventana queda fuera también cuando el foco pasa a la isla.
        internal void GuardContents()
        {
            Validate();
            var root = AutomationElement.FromHandle(Handle);
            if (root == null || root.Current.ProcessId != pid) throw new CaptureFailure(30);
            if (root.Current.IsPassword || root.FindFirst(TreeScope.Descendants,
                new PropertyCondition(AutomationElement.IsPasswordProperty, true)) != null) throw new CaptureFailure(31);
        }

        internal string ReadSelection()
        {
            if (String.IsNullOrEmpty(focusId)) throw new CaptureFailure(32);
            var runtime = focusId.Split(',').Select(x => Int32.Parse(x, CultureInfo.InvariantCulture)).ToArray();
            var root = AutomationElement.FromHandle(Handle);
            var element = root.GetRuntimeId().SequenceEqual(runtime) ? root : root.FindFirst(TreeScope.Descendants,
                new PropertyCondition(AutomationElement.RuntimeIdProperty, runtime));
            if (element == null) throw new CaptureFailure(32);
            GuardElement(element);
            // algunos editores exponen la selección desde el documento que contiene el control enfocado.
            for (int depth = 0; element != null && depth < 64; depth++)
            {
                object value;
                if (element.TryGetCurrentPattern(TextPattern.Pattern, out value))
                {
                    var ranges = ((TextPattern)value).GetSelection();
                    if (ranges.Length > 32) throw new CaptureFailure(33);
                    var result = new StringBuilder();
                    foreach (var range in ranges)
                    {
                        string selected = range.GetText(IslandContext.TextLimit + 1);
                        if (selected.Length == 0) continue;
                        if (result.Length != 0) result.AppendLine();
                        result.Append(selected);
                        if (result.Length > IslandContext.TextLimit) throw new CaptureFailure(33);
                    }
                    if (!String.IsNullOrWhiteSpace(result.ToString())) return result.ToString();
                }
                if (element.Current.NativeWindowHandle == AutomationHandle) break;
                element = TreeWalker.RawViewWalker.GetParent(element);
            }
            throw new CaptureFailure(32);
        }
    }
}
