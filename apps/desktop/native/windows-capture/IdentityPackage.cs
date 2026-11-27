// Build the helper's standalone test package using the Windows package writer.
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

public static class LuxyCaptureIdentityPackage
{
    [StructLayout(LayoutKind.Sequential)]
    private struct Settings { public int ForceZip32; public IntPtr HashMethod; }

    [ComImport, Guid("beb94909-e451-438b-b5a7-d79e767b75d8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IFactory { IWriter CreatePackageWriter(IStream stream, ref Settings settings); }

    [ComImport, Guid("9099e33b-246f-41e4-881a-008eb613f858"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IWriter
    {
        void AddPayloadFile([MarshalAs(UnmanagedType.LPWStr)] string file,
            [MarshalAs(UnmanagedType.LPWStr)] string type, int compression, IStream stream);
        void Close(IStream manifest);
    }

    [DllImport("shlwapi.dll", CharSet=CharSet.Unicode, PreserveSig=false)]
    private static extern void SHCreateStreamOnFileEx(string path, uint mode, uint attrs,
        [MarshalAs(UnmanagedType.Bool)] bool create, IStream template, out IStream stream);

    [DllImport("urlmon.dll", CharSet=CharSet.Unicode, PreserveSig=false)]
    private static extern void CreateUri(string uri, uint flags, IntPtr reserved, out IntPtr result);

    public static void Write(string manifest, string logo, string helper, string destination)
    {
        IStream output = null, xml = null, png = null, binary = null;
        IFactory factory = null;
        IWriter writer = null;
        var settings = new Settings();
        try
        {
            SHCreateStreamOnFileEx(manifest, 0x40, 0, false, null, out xml);
            SHCreateStreamOnFileEx(logo, 0x40, 0, false, null, out png);
            SHCreateStreamOnFileEx(helper, 0x40, 0, false, null, out binary);
            SHCreateStreamOnFileEx(destination, 0x1011, 0, true, null, out output);
            CreateUri("http://www.w3.org/2001/04/xmlenc#sha256", 0, IntPtr.Zero, out settings.HashMethod);
            factory = (IFactory)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("5842a140-ff9f-4166-8f5c-62f5b7b0c781")));
            writer = factory.CreatePackageWriter(output, ref settings);
            writer.AddPayloadFile("logo.png", "image/png", 0, png);
            writer.AddPayloadFile("windows-capture.exe", "application/octet-stream", 0, binary);
            writer.Close(xml);
            output.Commit(0);
        }
        finally
        {
            if (writer != null) Marshal.ReleaseComObject(writer);
            if (factory != null) Marshal.ReleaseComObject(factory);
            if (settings.HashMethod != IntPtr.Zero) Marshal.Release(settings.HashMethod);
            if (output != null) Marshal.ReleaseComObject(output);
            if (binary != null) Marshal.ReleaseComObject(binary);
            if (png != null) Marshal.ReleaseComObject(png);
            if (xml != null) Marshal.ReleaseComObject(xml);
        }
    }
}
