using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

// Only the diagnostic builds this file. The elevated test requires a normal
// WinForms window on Default. The other modes use a single-form private desktop.
internal static class OwnInputWindow
{
    const uint ReadDesktop = 1, Switch = 0x100;
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr CreateDesktop(string name, IntPtr device, IntPtr config, uint flags, uint access, IntPtr attributes);
    [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
    [DllImport("user32.dll", SetLastError = true)] static extern bool SetThreadDesktop(IntPtr desktop);
    [DllImport("user32.dll")] static extern bool SwitchDesktop(IntPtr desktop);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern bool GetUserObjectInformation(IntPtr handle, int index, System.Text.StringBuilder value, int length, out int used);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    static string DesktopName(IntPtr desktop) {
        var name = new System.Text.StringBuilder(256); int used;
        return desktop != IntPtr.Zero && GetUserObjectInformation(desktop, 2, name, 512, out used) ? name.ToString() : "";
    }
    static string InputName() {
        var current = OpenInputDesktop(0, false, ReadDesktop);
        try { return DesktopName(current); }
        finally { if (current != IntPtr.Zero) CloseDesktop(current); }
    }

    static volatile bool done;
    [MTAThread] static int Main(string[] args) {
        bool attended = args.Length == 1 && args[0] == "--attended-elevated";
        var original = OpenInputDesktop(0, false, attended ? ReadDesktop : ReadDesktop | Switch);
        if (!String.Equals(DesktopName(original), "Default", StringComparison.OrdinalIgnoreCase)) {
            Console.Error.WriteLine("La prueba requiere el escritorio ordinario desbloqueado.");return 2;
        }
        var name = attended ? "Default" : "LuxyInputTest" + Guid.NewGuid().ToString("N");
        var own = attended ? IntPtr.Zero : CreateDesktop(name, IntPtr.Zero, IntPtr.Zero, 0, 0x1ff, IntPtr.Zero);
        if (!attended && own == IntPtr.Zero) { CloseDesktop(original);return 3; }
        bool switched = false;
        int result = 1;
        try {
            if (!attended && !SetThreadDesktop(own))
                throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error(), "SetThreadDesktop");
            SetProcessDPIAware();
            using (var form = new Form()) {
                form.Text = "Luxy · Prueba de teclado y ratón";
                form.StartPosition = FormStartPosition.CenterScreen;
                form.ClientSize = new Size(480, 200);
                form.KeyPreview = true;
                form.Paint += (s,e) => e.Graphics.DrawString("Prueba local de Luxy. Se cerrará automáticamente.", form.Font, Brushes.Black, 20, 20);
                var hwnd = form.Handle;
                var previousForeground = GetForegroundWindow();
                bool move = false, down = false, up = false, wheel = false, keyDown = false, keyUp = false, text = false;
                int buttonDowns = 0, buttonUps = 0, typedCharacters = 0;
                form.MouseMove += (s,e) => { if (form.ClientRectangle.Contains(e.Location)) move = true; };
                form.MouseDown += (s,e) => { buttonDowns++; if (e.Button == MouseButtons.Left) down = true; };
                form.MouseUp += (s,e) => { buttonUps++; if (e.Button == MouseButtons.Left && down) up = true; };
                form.MouseWheel += (s,e) => { if (e.Delta == 120) wheel = true; };
                form.KeyDown += (s,e) => { if (e.KeyCode == Keys.F8) keyDown = true; };
                form.KeyUp += (s,e) => { if (e.KeyCode == Keys.F8 && keyDown) keyUp = true; };
                form.KeyPress += (s,e) => { typedCharacters++; if (e.KeyChar == '\u00f1') text = true; };
                bool negative = args.Length == 1 && args[0] == "--expect-elevated-pause";
                if (!attended && !negative && (args.Length != 1 || args[0] != "--run")) {
                    Console.WriteLine("PREFLIGHT " + name); Console.ReadLine();return 0;
                }
                var originalName = DesktopName(original);
                if (InputName() != originalName || (!attended && !SwitchDesktop(own)))
                    throw new InvalidOperationException("El escritorio de entrada cambió.");
                switched = !attended;
                // The independent deadline restores the original desktop even if the UI loop stalls.
                var watchdog = new Thread(() => {
                    Thread.Sleep(attended ? 40000 : 12000);
                    if (attended || (InputName() == name && SwitchDesktop(original))) Environment.Exit(4);
                });
                watchdog.IsBackground = true; watchdog.Start();
                bool ready = false;
                Action publishReady = () => {
                    if (ready || GetForegroundWindow() != hwnd) return;
                    ready = true;
                    var target = form.PointToScreen(new Point(120,100));var desktop = SystemInformation.VirtualScreen;
                    Console.WriteLine("READY {0} {1} {2} {3} {4} {5} {6} {7}",name,hwnd.ToInt64(),target.X,target.Y,desktop.X,desktop.Y,desktop.Width,desktop.Height);
                    var stop = new Thread(() => { Console.ReadLine();done = true; });
                    stop.IsBackground = true;stop.Start();
                };
                form.Shown += (s,e) => {
                    form.Activate(); SetForegroundWindow(hwnd);
                    publishReady();
                    if (!attended && !ready) form.Close();
                    if (attended && !ready) Console.WriteLine("WAITING_FOR_OWN_WINDOW");
                };
                if (attended) form.FormClosing += (s,e) => {
                    if (previousForeground != hwnd && previousForeground != IntPtr.Zero && GetForegroundWindow() == hwnd)
                        SetForegroundWindow(previousForeground);
                };
                using (var timer = new System.Windows.Forms.Timer { Interval = 30 }) {
                    timer.Tick += (s,e) => {
                        if (done || InputName() != name) form.Close();
                        else if (attended && !ready) publishReady();
                    };
                    timer.Start();
                    Application.Run(form);
                }
                Console.WriteLine("RECEIVED move={0} down={1} up={2} wheel={3} keyDown={4} keyUp={5} unicode={6}",move,down,up,wheel,keyDown,keyUp,text);
                bool matched = negative ? !(down || up || wheel || keyDown || keyUp || text)
                                        : move && down && up && wheel && keyDown && keyUp && text;
                if (attended) {
                    bool exact = buttonDowns == 1 && buttonUps == 1 && typedCharacters == 1;
                    Console.WriteLine("ATTENDED isolatedTarget={0} buttonDowns={1} buttonUps={2} typedCharacters={3}",
                        exact, buttonDowns, buttonUps, typedCharacters);
                    Console.WriteLine("RESTORED " + String.Equals(InputName(), originalName, StringComparison.OrdinalIgnoreCase));
                    matched = matched && exact;
                }
                result = matched ? 0 : 5;
            }
        } catch (Exception ex) { Console.Error.WriteLine(ex.Message); }
        finally {
            if (switched && InputName() == name && !SwitchDesktop(original)) result = 6;
            if (switched) Console.WriteLine("RESTORED " + String.Equals(InputName(), DesktopName(original), StringComparison.OrdinalIgnoreCase));
            CloseDesktop(original);
            // The thread's desktop is released automatically at process exit.
        }
        return result;
    }
}
