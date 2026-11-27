using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Windows.Foundation.Metadata;
using Windows.Graphics.Capture;
using Windows.Security.Authorization.AppCapabilityAccess;

namespace Luxy.WindowsCapture
{
    internal static class BorderlessCapture
    {
        internal const int MissingIdentity = 20, NeedsConsent = 21, Unsupported = 22, Forbidden = 23;
        private const string Capability = "graphicsCaptureWithoutBorder";

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetCurrentPackageFullName(ref uint count, IntPtr name);

        internal static int Status()
        {
            if (!ApiInformation.IsPropertyPresent("Windows.Graphics.Capture.GraphicsCaptureSession", "IsBorderRequired"))
                return Unsupported;
            uint count = 0;
            if (GetCurrentPackageFullName(ref count, IntPtr.Zero) != 122 || count == 0) return MissingIdentity;
            var access = AppCapability.Create(Capability).CheckAccess();
            if (access == AppCapabilityAccessStatus.Allowed) return 0;
            if (access == AppCapabilityAccessStatus.DeniedBySystem ||
                access == AppCapabilityAccessStatus.NotDeclaredByApp) return Forbidden;
            return NeedsConsent;
        }

        // Only invoked by a local action before the host starts listening.
        internal static int Request()
        {
            int status = Status();
            if (status != NeedsConsent) return status;
            var thread = new Thread(delegate()
            {
                using (var owner = new Form())
                {
                    owner.Text = "Luxy Remote · Permiso de captura sin borde";
                    owner.Width = 440; owner.Height = 105;
                    owner.StartPosition = FormStartPosition.CenterScreen;
                    owner.Controls.Add(new Label { Dock = DockStyle.Fill, TextAlign = System.Drawing.ContentAlignment.MiddleCenter,
                        Text = "Autoriza la captura sin borde en el cuadro de Windows." });
                    owner.Shown += async delegate
                    {
                        try {
                            owner.Activate();
                            var operation = GraphicsCaptureAccess.RequestAccessAsync(GraphicsCaptureAccessKind.Borderless);
                            try {
                                var finished = new TaskCompletionSource<bool>();
                                operation.Completed = delegate { finished.TrySetResult(true); };
                                await finished.Task;
                                status = operation.GetResults() == AppCapabilityAccessStatus.Allowed ? Status() : NeedsConsent;
                            } finally { operation.Close(); }
                        } catch { status = Forbidden; }
                        finally { if (!owner.IsDisposed) owner.Close(); }
                    };
                    Application.Run(owner);
                }
            });
            thread.SetApartmentState(ApartmentState.STA);
            thread.Start(); thread.Join();
            return status;
        }

        internal static void Start(GraphicsCaptureSession session)
        {
            Start(Status(), delegate { session.IsBorderRequired = false; },
                delegate { return session.IsBorderRequired; }, session.StartCapture);
        }

        internal static void Start(int status, Action removeBorder, Func<bool> borderRequired, Action start)
        {
            if (status != 0) throw new CaptureFailure(status);
            removeBorder();
            if (borderRequired()) throw new CaptureFailure(Forbidden);
            start();
        }
    }
}
