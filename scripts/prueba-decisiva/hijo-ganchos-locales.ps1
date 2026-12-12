# Hijo de probar-muerte-gancho.ps1. Instala $n ganchos LOCALES de su propio hilo
# (WH_CALLWNDPROC): no ven nada de ningún otro proceso, ni entrada de nadie.
# Anota cuántos objetos USER tiene antes y después y espera a que lo maten.
param([int]$n, [string]$dir)
$ErrorActionPreference = 'Stop'
$salida = Join-Path $dir ('hijo-' + $n + '.txt')
try {
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class GanchosLocales
{
    public delegate IntPtr Proc(int codigo, IntPtr w, IntPtr l);
    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int tipo, Proc proc, IntPtr modulo, uint hilo);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr gancho, int codigo, IntPtr w, IntPtr l);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
    [DllImport("user32.dll")] static extern uint GetGuiResources(IntPtr proceso, uint tipo);

    // En un campo, para que el recolector no libere los delegados.
    static readonly List<Proc> vivos = new List<Proc>();

    public static uint Objetos() { return GetGuiResources(GetCurrentProcess(), 1); }  // GR_USEROBJECTS

    public static int Instalar(int n)
    {
        uint hilo = GetCurrentThreadId();
        int instalados = 0;
        for (int i = 0; i < n; i++)
        {
            Proc proc = Siguiente;
            vivos.Add(proc);
            if (SetWindowsHookEx(4, proc, IntPtr.Zero, hilo) != IntPtr.Zero) instalados++;  // 4 = WH_CALLWNDPROC
        }
        return instalados;
    }

    static IntPtr Siguiente(int codigo, IntPtr w, IntPtr l) { return CallNextHookEx(IntPtr.Zero, codigo, w, l); }
}
'@
    $antes = [GanchosLocales]::Objetos()
    $instalados = [GanchosLocales]::Instalar($n)
    $despues = [GanchosLocales]::Objetos()
    [IO.File]::WriteAllText($salida, ('{0} {1} {2} {3}' -f $antes, $instalados, $despues, $PID))
}
catch {
    [IO.File]::WriteAllText($salida, ('ERROR ' + ($_ | Out-String)))
    exit 3
}
# Sigue vivo con los ganchos puestos hasta que el padre lo mate.
Start-Sleep -Seconds 60
