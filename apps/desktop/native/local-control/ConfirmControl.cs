using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// A one-shot local dialog. Its process has the same token as Luxy; it never
// requests elevation, sends input, or accepts a command over the network.
internal static class ConfirmControl
{
    [StructLayout(LayoutKind.Sequential)]
    struct InputSource { internal uint Device; internal uint Origin; }
    [DllImport("user32.dll")] static extern bool GetCurrentInputMessageSource(out InputSource source);
    [DllImport("user32.dll")] static extern uint InSendMessageEx(IntPtr reserved);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    sealed class LocalButton : Button
    {
        internal Action Approve;
        bool mouseDown, spaceDown;

        bool LocalDevice(uint device)
        {
            InputSource source;
            // Windows classifies SendInput from a process without UIAccess as
            // IMO_INJECTED. IMO_HARDWARE includes OS-trusted UIAccess software.
            return FindForm() != null && GetForegroundWindow() == FindForm().Handle &&
                InSendMessageEx(IntPtr.Zero) == 0 &&
                GetCurrentInputMessageSource(out source) && source.Device == device && source.Origin == 1;
        }

        protected override void OnLostFocus(EventArgs e)
        {
            mouseDown = spaceDown = false;
            base.OnLostFocus(e);
        }

        protected override void WndProc(ref Message m)
        {
            const int MouseDown = 0x0201, MouseUp = 0x0202, KeyDown = 0x0100, KeyUp = 0x0101;
            if (m.Msg == MouseDown) mouseDown = LocalDevice(2);
            if (m.Msg == KeyDown && m.WParam.ToInt32() == (int)Keys.Space)
                spaceDown = LocalDevice(1) && Focused;
            bool approve = false;
            if (m.Msg == MouseUp)
            {
                int xy = unchecked((int)m.LParam.ToInt64());
                var location = new Point((short)xy, (short)(xy >> 16));
                approve = mouseDown && LocalDevice(2) && ClientRectangle.Contains(location);
                mouseDown = false;
            }
            if (m.Msg == KeyUp && m.WParam.ToInt32() == (int)Keys.Space)
            {
                approve = spaceDown && LocalDevice(1) && Focused;
                spaceDown = false;
            }
            base.WndProc(ref m);
            // Click, accessibility Invoke, WM_COMMAND and dialog results never
            // authorize the session. Only the verified input pair reaches here.
            if (approve && Approve != null) Approve();
        }
    }

    [STAThread] static int Main(string[] args)
    {
        if (args.Length < 1 || args.Length > 2 || args[0].Length < 1 || args[0].Length > 80) return 1;
        // Segundo argumento opcional: "saved" en el alta (el permiso queda guardado) o "session".
        if (args.Length == 2 && args[1] != "saved" && args[1] != "session") return 1;
        bool saved = args.Length == 2 && args[1] == "saved";
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        using (var form = new Form())
        using (var timer = new Timer { Interval = 30000 })
        {
            form.Text = "Luxy Remote · Permiso de control";
            form.AutoScaleMode = AutoScaleMode.Dpi;
            form.FormBorderStyle = FormBorderStyle.FixedDialog;
            form.StartPosition = FormStartPosition.CenterScreen;
            form.MaximizeBox = form.MinimizeBox = false;
            form.ClientSize = new Size(495, 185);
            var label = new Label { Left = 16, Top = 14, Width = 461, Height = 115, UseMnemonic = false,
                Text = "«" + args[0] + "» solicita ver tu pantalla y usar el ratón y el teclado." +
                    Environment.NewLine + Environment.NewLine + (saved
                        ? "Si permites el control, podrá utilizar las aplicaciones del escritorio con los permisos de tu cuenta. El permiso queda guardado: cada reconexión entrará sin preguntar hasta que lo retires desde la bandeja de Luxy."
                        : "Si permites el control, podrá utilizar las aplicaciones del escritorio con los permisos de tu cuenta durante esta sesión. Puedes cortarla desde la bandeja de Luxy.") };
            string decision = null;
            var cancel = new Button { Left = 16, Top = 134, Width = 105, Height = 35, Text = "Rechazar", TabIndex = 0 };
            var view = new LocalButton { Left = 131, Top = 134, Width = 105, Height = 35, Text = "Solo ver", TabIndex = 1 };
            var allow = new LocalButton { Left = 246, Top = 134, Width = 233, Height = 35, Text = "Ver y controlar", TabIndex = 2 };
            cancel.Click += (s,e) => form.Close();
            view.Approve = () => { decision = "view"; form.Close(); };
            allow.Approve = () => { decision = "control"; form.Close(); };
            form.CancelButton = cancel;
            form.Controls.AddRange(new Control[] { label, cancel, view, allow });
            form.Shown += (s,e) => { cancel.Focus(); timer.Start(); };
            timer.Tick += (s,e) => form.Close();
            Application.Run(form);
            if (decision != null) Console.WriteLine(decision);
            return decision != null ? 0 : 1;
        }
    }
}
