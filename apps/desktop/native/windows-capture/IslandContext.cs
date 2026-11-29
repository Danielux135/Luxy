using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

namespace Luxy.WindowsCapture
{
    internal static class IslandContext
    {
        internal const int TextLimit = 6000;
        private const int PngLimit = 4 * 1024 * 1024;

        internal static int Run(string[] args)
        {
            try
            {
                int host;
                if (args.Length < 2 || !Int32.TryParse(args[1], NumberStyles.None, CultureInfo.InvariantCulture, out host) || host < 1) return 2;
                if (!MonitorBinding.SetProcessDpiAwarenessContext(new IntPtr(-4))) return 30;
                DesktopGuard.Validate();
                object result;
                long hwnd;
                if (args[0] == "--island-bind" && args.Length == 3 &&
                    Int64.TryParse(args[2], NumberStyles.None, CultureInfo.InvariantCulture, out hwnd) && hwnd > 0)
                    result = IslandWindow.Bind(host, new IntPtr(hwnd)).Describe();
                else
                {
                    var target = IslandWindow.FromArguments(args, host);
                    target.GuardContents();
                    if (args[0] == "--island-selection") result = new { text = target.ReadSelection() };
                    else if (args[0] == "--island-window") result = Snapshot(target);
                    else return 2;
                    target.GuardContents();
                }
                string json = new JavaScriptSerializer { MaxJsonLength = 6 * 1024 * 1024 }.Serialize(result);
                var bytes = Encoding.UTF8.GetBytes(json);
                using (var output = Console.OpenStandardOutput()) output.Write(bytes, 0, bytes.Length);
                return 0;
            }
            catch (CaptureFailure problem) { return problem.Code; }
            catch { return 34; }
        }

        private static object Snapshot(IslandWindow target)
        {
            int width, height;
            byte[] pixels;
            using (var source = FrameSource.ForWindow(target.Handle))
                pixels = source.ReadWindow(target.Validate, out width, out height);
            if (pixels == null || pixels.Length != checked(width * height * 4)) throw new CaptureFailure(34);
            // tanto el PNG visible como el OCR usan esta misma copia. Windows espera los canales en BGRA.
            for (int i = 0; i < pixels.Length; i += 4)
            {
                byte red = pixels[i]; pixels[i] = pixels[i + 2]; pixels[i + 2] = red;
            }
            byte[] png;
            using (var bitmap = new Bitmap(width, height, PixelFormat.Format32bppArgb))
            using (var stream = new MemoryStream())
            {
                var data = bitmap.LockBits(new Rectangle(0, 0, width, height), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
                try {
                    for (int y = 0; y < height; y++)
                        Marshal.Copy(pixels, y * width * 4, IntPtr.Add(data.Scan0, y * data.Stride), width * 4);
                } finally { bitmap.UnlockBits(data); }
                bitmap.Save(stream, ImageFormat.Png);
                if (stream.Length > PngLimit) throw new CaptureFailure(35);
                png = stream.ToArray();
            }
            string notice = null, text = "";
            try
            {
                var engine = OcrEngine.TryCreateFromUserProfileLanguages();
                if (engine == null) notice = "Windows no tiene un idioma de reconocimiento disponible.";
                else {
                    text = Recognize(engine, pixels, width, height);
                    if (text.Length > TextLimit) { text = ""; notice = "El texto reconocido supera el límite. Puedes utilizar la imagen."; }
                    else if (text.Length == 0) notice = "Windows no distinguió texto en esta imagen.";
                }
            }
            catch { notice = "Windows no pudo reconocer el texto. La imagen sigue disponible."; }
            return new { text = text, imageDataUrl = "data:image/png;base64," + Convert.ToBase64String(png), notice = notice };
        }

        private static string Recognize(OcrEngine engine, byte[] pixels, int width, int height)
        {
            using (var writer = new DataWriter())
            {
                writer.WriteBytes(pixels);
                using (var bitmap = SoftwareBitmap.CreateCopyFromBuffer(writer.DetachBuffer(), BitmapPixelFormat.Bgra8,
                    width, height, BitmapAlphaMode.Ignore))
                {
                    var operation = engine.RecognizeAsync(bitmap);
                    try {
                        var finished = new TaskCompletionSource<bool>();
                        operation.Completed = delegate { finished.TrySetResult(true); };
                        if (!finished.Task.Wait(3000)) throw new TimeoutException();
                        return String.Join("\n", operation.GetResults().Lines.Select(line => line.Text)).Trim();
                    } finally {
                        if (operation.Status == Windows.Foundation.AsyncStatus.Started) operation.Cancel();
                        else operation.Close();
                    }
                }
            }
        }
    }
}
