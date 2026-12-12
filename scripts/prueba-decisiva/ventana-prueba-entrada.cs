// Ventana de prueba de entrada remota para Luxy Remote («Acceso a mis equipos»).
//
// Anota en un TSV (UTF-8 con BOM, cabecera en la primera línea) tres fuentes:
//
// - «ventana»: cada clic, tecla, carácter, rueda y movimiento que Windows
//   entrega a ESTA ventana, con el origen de GetCurrentInputMessageSource. Se
//   lee dos veces por mensaje: al sacarlo de la cola (filtro del bucle de
//   WinForms) y al despacharlo (WndProc), que es donde lo lee
//   luxy-confirm-control.exe. El movimiento físico sólo se cuenta.
// - «gancho»: ganchos globales de bajo nivel (WH_KEYBOARD_LL y WH_MOUSE_LL).
//   Ven la entrada de TODAS las ventanas del escritorio con la bandera de
//   inyección de Windows, así que un «cero inyectadas» no depende de qué
//   ventana estuviera delante. Sólo escriben fila para lo inyectado:
//   - de una tecla, si es texto (VK_PACKET, la vía de texto de Luxy) o no, y si
//     se pulsó o se soltó. Nunca cuál, ni si iba con Alt;
//   - de un clic o de la rueda, dónde. De un movimiento, no.
//   De lo físico sólo cuentan cuántas hay en cada fase y la hora de la primera y
//   la última por dispositivo; en pantalla sólo se ve si ha habido. Cuenta como
//   inyectado lo que llegue por un programa de control remoto (AnyDesk,
//   Escritorio remoto de Chrome), por el teclado en pantalla o por un programa que
//   reescriba teclas. No bloquean ni cambian nada: siempre llaman a
//   CallNextHookEx.
// - «meta»: fase, primer plano (EVENT_SYSTEM_FOREGROUND más un sondeo),
//   resúmenes, texto del cuadro, reloj y errores.
//
// Orígenes (documentación de INPUT_MESSAGE_ORIGIN_ID): INYECTADA = SendInput
// de un proceso sin UIAccess, Luxy Remote o cualquier otro; HARDWARE =
// dispositivo físico o proceso con UIAccess. Luxy Remote manda siempre
// dwExtraInfo 0 (input-backend-koffi.ts): lo inyectado con extrainfo distinto
// de 0 se cuenta aparte porque seguro que no es Luxy. Un 0 no prueba que lo sea.
//
// No envía entrada, no abre la red y sólo escribe en la carpeta que recibe.
//
// Los ganchos globales se instalan cuando la ventana ya se ve y su bucle de
// mensajes corre (Shown): antes nadie los atendería y la entrada de todo el
// escritorio esperaría. Si la ventana no llega a verse, no se instalan. Se
// quitan al cerrarla, y ella se cierra sola a los CADUCIDAD_MS de abrirse. Si el
// proceso muere, Windows destruye sus ganchos con él: medido con ganchos
// locales (GetGuiResources); la documentación sólo lo dice del de primer plano.
// Si el hilo se cuelga sin morir, cada gancho de bajo nivel (teclado y ratón)
// hace esperar hasta 1 s (LowLevelHooksTimeout) la primera entrada de su
// dispositivo: son al menos dos esperas. Según la documentación, Windows lo
// quita entonces sin avisar; no está medido tras cuántos plazos.
//
// Ninguna celda del TSV lleva comillas dobles (van como \x22): Import-Csv
// tomaría una celda que empieza por comilla como entrecomillada y se tragaría
// las filas siguientes sin avisar.
//
// Se arranca sólo con prueba-decisiva.ps1 -Accion lanzar, tras el sí de Daniel
// a abrirla: comprueba el SHA-256 aprobado, compila esos mismos bytes y la lanza
// fuera del job de la app de Claude. Nunca con Add-Type -Path y una llamada a
// Ejecutar: se saltaría esas comprobaciones. Ejecutar(carpeta) pone los ganchos
// globales; EjecutarSinGancho(carpeta), no.
// La fase se lee de <carpeta>\fase.txt cada 250 ms. Se escribe con
// [IO.File]::WriteAllText y un nombre ASCII: Set-Content choca con la lectura.
// La fase «fin» cierra la ventana como su X.
//
// C# 5: lo compila el CodeDom de .NET Framework que usa Add-Type en PowerShell 5.1.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

public static class LuxyPruebaEntrada
{
    [StructLayout(LayoutKind.Sequential)]
    struct InputSource { public uint Device; public uint Origin; }

    [StructLayout(LayoutKind.Sequential)]
    struct DatosTecladoLL { public uint Vk; public uint Scan; public uint Flags; public uint Time; public IntPtr Extra; }

    [StructLayout(LayoutKind.Sequential)]
    struct DatosRatonLL { public int X; public int Y; public uint Datos; public uint Flags; public uint Time; public IntPtr Extra; }

    delegate IntPtr GanchoProc(int codigo, IntPtr wParam, IntPtr lParam);
    delegate void EventoVentanaProc(IntPtr gancho, uint evento, IntPtr hwnd, int objeto, int hijo, uint hilo, uint tiempo);

    [DllImport("user32.dll")] static extern bool GetCurrentInputMessageSource(out InputSource source);
    [DllImport("user32.dll")] static extern uint InSendMessageEx(IntPtr reserved);
    [DllImport("user32.dll")] static extern IntPtr GetMessageExtraInfo();
    [DllImport("user32.dll")] static extern int GetMessageTime();
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int orden);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int tipo, GanchoProc proc, IntPtr modulo, uint hilo);
    [DllImport("user32.dll", SetLastError = true)] static extern bool UnhookWindowsHookEx(IntPtr gancho);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr gancho, int codigo, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint minimo, uint maximo, IntPtr modulo, EventoVentanaProc proc, uint pid, uint hilo, uint opciones);
    [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr gancho);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string nombre);
    [DllImport("kernel32.dll")] static extern uint GetTickCount();
    [DllImport("kernel32.dll")] static extern void GetSystemTimePreciseAsFileTime(out long horaArchivo);
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll")] static extern uint GetCurrentProcessId();
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool ProcessIdToSessionId(uint pid, out uint session);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool result);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetTokenInformation(IntPtr token, int cls, IntPtr buffer, int length, out int returned);
    [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);
    [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthority(IntPtr sid, uint index);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

    const int WM_ACTIVATE = 0x0006, WM_PASTE = 0x0302;
    const int SW_SHOWNORMAL = 1;
    const int WM_NCMOUSEMOVE = 0x00A0;
    const int WM_KEYDOWN = 0x0100, WM_KEYUP = 0x0101, WM_CHAR = 0x0102, WM_SYSKEYDOWN = 0x0104, WM_SYSKEYUP = 0x0105, WM_SYSCHAR = 0x0106;
    const int WM_MOUSEMOVE = 0x0200, WM_MOUSEWHEEL = 0x020A, WM_MOUSEHWHEEL = 0x020E;
    const int WM_XBUTTONDOWN = 0x020B, WM_XBUTTONUP = 0x020C, WM_XBUTTONDBLCLK = 0x020D;
    const int VK_PACKET = 0xE7;
    const int WH_KEYBOARD_LL = 13, WH_MOUSE_LL = 14;
    const uint LLKHF_LOWER_IL_INJECTED = 0x02, LLKHF_INJECTED = 0x10;
    const uint LLMHF_INJECTED = 0x01, LLMHF_LOWER_IL_INJECTED = 0x02;
    const uint EVENT_SYSTEM_FOREGROUND = 0x0003, WINEVENT_OUTOFCONTEXT = 0x0000;

    // Lo inyectado espera en memoria hasta que el bucle queda libre: el gancho
    // no escribe en disco porque Windows lo quita SIN AVISAR si el hilo tarda
    // más que LowLevelHooksTimeout en atenderlo. Si se llega al tope, se avisa
    // en pantalla y en el registro.
    const int TOPE_COLA_GANCHO = 50000;

    // Filas del gancho por pasada: escribir de golpe una cola larga bloquearía
    // el hilo, y con él el gancho, más de lo que Windows tolera.
    const int LOTE_GANCHO = 2000;

    // Cada cuánto llega al disco lo escrito, como mucho. Las filas que el
    // operador espera ver (FASE, PRIMER-PLANO, ERROR) se asientan al momento.
    const int ASIENTO_MS = 200;

    // La ventana se cierra sola al cumplirse este plazo desde que se abrió, con
    // ganchos o sin ellos: una prueba olvidada no deja el escritorio vigilado, ni
    // por los ganchos ni por el sondeo del primer plano.
    const long CADUCIDAD_MS = 120L * 60 * 1000;

    // Programas que también inyectan con SendInput y que ninguna de las dos
    // fuentes distingue de Luxy Remote. Que estén abiertos no prueba que
    // inyecten; que no lo estén, sí que no fueron ellos.
    static readonly string[] INYECTORES = {
        "remoting_desktop", "AnyDesk", "TeamViewer", "rustdesk", "parsecd", "codex-computer-use-swift" };

    // Índices de origen en los contadores. INY_X: inyectada con extrainfo
    // distinto de 0, que no es de Luxy. En el gancho, HW es «no inyectada».
    const int INY = 0, HW = 1, OTRA = 2, INY_X = 3;

    static readonly string[] COLUMNAS = {
        "secuencia", "utc", "local", "ms", "tick", "utc_evento", "fase", "fuente", "control", "mensaje", "detalle",
        "dispositivo", "origen", "origen_bucle", "origen_despacho", "sendmessage", "extrainfo", "nota" };

    sealed class Contadores
    {
        public readonly int[] Cualquiera = new int[4];
        public readonly int[] Clics = new int[4];
        public readonly int[] Teclas = new int[4];
        public readonly int[] Texto = new int[4];
        public readonly int[] Caracteres = new int[4];
        public readonly int[] Rueda = new int[4];
        public readonly int[] Movimientos = new int[4];
        public int Discrepancias;

        public string Resumen(bool gancho)
        {
            StringBuilder texto = new StringBuilder();
            Parte(texto, "cualquiera", Cualquiera, gancho);
            Parte(texto, "clics", Clics, gancho);
            Parte(texto, "teclas", Teclas, gancho);
            Parte(texto, "texto VK_PACKET", Texto, gancho);
            if (!gancho) Parte(texto, "caracteres", Caracteres, gancho);
            Parte(texto, "rueda", Rueda, gancho);
            Parte(texto, "movimientos", Movimientos, gancho);
            if (!gancho) texto.Append(" · discrepancias ").Append(Discrepancias);
            return texto.ToString();
        }

        static void Parte(StringBuilder texto, string nombre, int[] v, bool gancho)
        {
            if (texto.Length > 0) texto.Append(" · ");
            texto.Append(nombre).Append(" iny=").Append(v[INY] + v[INY_X]).Append(" [extra≠0: ").Append(v[INY_X]).Append("] ");
            texto.Append(gancho ? "fisica=" : "hw=").Append(v[HW]);
            if (!gancho) texto.Append(" otra=").Append(v[OTRA]);
        }
    }

    // Lo que dice GetCurrentInputMessageSource en un momento dado.
    sealed class Lectura
    {
        public bool Ok;
        public uint Dispositivo;
        public uint Origen;

        public static Lectura Ahora()
        {
            InputSource fuente;
            Lectura lectura = new Lectura();
            lectura.Ok = GetCurrentInputMessageSource(out fuente);
            lectura.Dispositivo = fuente.Device;
            lectura.Origen = fuente.Origin;
            return lectura;
        }

        public string Texto()
        {
            return Ok ? NombreOrigen(Origen) : "ERROR";
        }
    }

    // Un mensaje de entrada de esta ventana: lo leído en la cola y al despacharlo.
    sealed class Evento
    {
        public int Msg;
        public IntPtr Hwnd, W, L;
        public DateTime Utc;
        public long Ms;
        public uint Tick;          // GetMessageTime: cuándo entró en la cola
        public long Extra;
        public Lectura Bucle;      // null: no pasó por el bucle de WinForms
        public Lectura Despacho;   // null: WinForms lo consumió antes de despacharlo
        public uint Enviado;       // InSendMessageEx durante el despacho
        public bool Propagado;     // copia de rueda que DefWindowProc reenvía al padre
        public string Control = "-";
        public int Indice = OTRA;
        public string Origen = "-";
        public long Secuencia;
    }

    // Una entrada inyectada vista por el gancho global, a la espera de escribirse.
    sealed class EventoGancho
    {
        public bool Teclado, Texto, BajaIntegridad;
        public int Msg, X, Y;
        public uint Datos, Tick;
        public long Extra, Ms;
        public DateTime Utc;
        public string Fase;
    }

    // Una fila del TSV. Lo que queda en null se escribe como «-».
    sealed class Fila
    {
        public DateTime Utc = Ahora();
        public long Ms = -1;
        public string Tick, UtcEvento, Fase, Fuente = "meta", Control, Mensaje, Detalle, Dispositivo,
            Origen, Bucle, Despacho, Enviado, Extra, Nota;
    }

    static StreamWriter registro;
    static string rutaRegistro, rutaFase;
    static readonly Stopwatch reloj = new Stopwatch();
    static uint tickReferencia;
    static DateTime utcReferencia;
    static long secuencia;
    static string fase = "0-inicio";
    static string ultimo = "sin eventos todavía";
    static Contadores ventanaFase = new Contadores(), ventanaTotal = new Contadores();
    static Contadores ganchoFase = new Contadores(), ganchoTotal = new Contadores();
    static Evento pendiente, ultimaTecla, ultimoEventoVentana;
    static int profundidadRueda;
    static bool cerrado;
    static int errores;
    static long ultimoRefresco = -1000;
    static long ultimoAsiento;

    static IntPtr ultimoPrimerPlano;
    static bool primerPlanoConocido;
    static int cambiosPrimerPlano;
    static string textoPrimerPlano = "sin dato todavía";

    static GanchoProc procTeclado, procRaton;   // en campos para que el recolector no los libere
    static EventoVentanaProc procPrimerPlano;
    static IntPtr ganchoTeclado, ganchoRaton, ganchoPrimerPlano;
    static string estadoGanchos = "sin instalar";
    static readonly List<EventoGancho> colaGancho = new List<EventoGancho>();
    static long descartadosGancho, descartadosAnotados;
    static int erroresGancho, erroresGanchoAnotados;
    static string ultimoErrorGancho = "";
    // Por dispositivo (TECLADO, RATON): Windows quita en silencio cada gancho
    // por separado y no lo vuelve a poner. La entrada física que ve cada uno
    // al final prueba que estuvo vivo en todas las fases anteriores.
    const int TECLADO = 0, RATON = 1;
    static readonly DateTime[] primeraFisicaFase = new DateTime[2], ultimaFisicaFase = new DateTime[2];
    static readonly DateTime[] primeraInyectadaFase = new DateTime[2], ultimaInyectadaFase = new DateTime[2];
    static DateTime ultimaInyectadaUtc;
    static bool hayInyectadaGancho;
    static bool ganchoInstalado;        // algún gancho LL llegó a instalarse
    static bool ganchosPuestos;         // y sigue puesto
    static long abiertaDesdeMs;         // reloj al abrir el registro: de ahí cuenta CADUCIDAD_MS
    static bool caducada;
    static string inyectoresPantalla = "sin mirar todavía";

    static Form ventanaPrincipal;
    static Label etiquetaFase, etiquetaPrimerPlano, etiquetaContadores, etiquetaGancho, etiquetaUltimo, etiquetaInyectores;
    static TextBox cuadro;

    sealed class Filtro : IMessageFilter
    {
        public bool PreFilterMessage(ref Message m)
        {
            try
            {
                if (EsEntrada(m.Msg))
                {
                    Lectura bucle = Lectura.Ahora();
                    Soltar();
                    Evento evento = Nuevo(ref m);
                    evento.Bucle = bucle;
                    pendiente = evento;
                }
            }
            catch (Exception error) { Fallo(error); }
            return false;  // nunca consume el mensaje
        }
    }

    // Cada control visible anota lo que recibe antes de procesarlo, para que
    // ningún píxel de la ventana quede sin registro.
    sealed class Ventana : Form
    {
        protected override void WndProc(ref Message m)
        {
            bool rueda = Antes("ventana", ref m);
            try { base.WndProc(ref m); }
            finally { if (rueda) profundidadRueda--; }
        }
    }

    sealed class Rotulo : Label
    {
        public Rotulo(string nombre) { Name = nombre; UseMnemonic = false; AutoSize = false; }
        protected override void WndProc(ref Message m)
        {
            bool rueda = Antes(Name, ref m);
            try { base.WndProc(ref m); }
            finally { if (rueda) profundidadRueda--; }
        }
    }

    sealed class ZonaClic : Panel
    {
        public ZonaClic() { Name = "zona"; DoubleBuffered = true; }
        protected override void WndProc(ref Message m)
        {
            bool rueda = Antes("zona", ref m);
            try { base.WndProc(ref m); }
            finally { if (rueda) profundidadRueda--; }
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            TextRenderer.DrawText(e.Graphics, "Zona de clic: pulsa aquí desde el portátil", Font, ClientRectangle,
                Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak);
        }
    }

    sealed class Cuadro : TextBox
    {
        public Cuadro() { Name = "texto"; }
        protected override void WndProc(ref Message m)
        {
            // Pegar metería en el registro lo que haya en el portapapeles del
            // sobremesa. Los atajos y el menú ya están quitados (ShortcutsEnabled);
            // esto descarta además un WM_PASTE que llegue de otro sitio.
            if (m.Msg == WM_PASTE)
            {
                try { Meta("PEGAR", "descartado: el cuadro no admite pegar"); } catch (Exception error) { Fallo(error); }
                return;
            }
            bool rueda = Antes("texto", ref m);
            try { base.WndProc(ref m); }
            finally { if (rueda) profundidadRueda--; }
        }
    }

    public static int Ejecutar(string carpeta) { return Arrancar(carpeta, true); }

    public static int EjecutarSinGancho(string carpeta) { return Arrancar(carpeta, false); }

    static int Arrancar(string carpeta, bool conGancho)
    {
        bool nueva;
        // Dos ventanas a la vez darían dos registros, y leer el que no es daría un falso cero.
        using (System.Threading.Mutex unica = new System.Threading.Mutex(true, "Local\\LuxyPruebaEntrada", out nueva))
        {
            if (!nueva)
            {
                EscribirError(carpeta, "Ya hay otra ventana de prueba abierta en esta sesión de Windows.");
                return 4;
            }
            try { return Dentro(carpeta, conGancho); }
            catch (Exception error)
            {
                EscribirError(carpeta, error.ToString());
                Fallo(error);
                try { Cerrar(); } catch (Exception) { }
                return 2;
            }
            finally { unica.ReleaseMutex(); }
        }
    }

    static int Dentro(string carpeta, bool conGancho)
    {
        Directory.CreateDirectory(carpeta);
        string proceso = DatosDelProceso();
        AbrirRegistro(carpeta, proceso);
        LeerFase(true);
        // Sin esto, una excepción en un manejador abre el diálogo modal de
        // WinForms en el escritorio de Daniel en vez de quedar anotada.
        try { Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException); }
        catch (InvalidOperationException error) { Fallo(error); }
        Application.ThreadException += delegate(object remitente, System.Threading.ThreadExceptionEventArgs argumentos)
        {
            Fallo(argumentos.Exception);
        };
        Application.EnableVisualStyles();
        Application.AddMessageFilter(new Filtro());
        Application.Idle += delegate
        {
            try { Soltar(); VaciarGancho(); } catch (Exception error) { Fallo(error); }
        };
        using (Ventana ventana = Construir(proceso))
        {
            if (conGancho) estadoGanchos = "se instalan al mostrarse la ventana";
            else
            {
                estadoGanchos = "desactivado al arrancar (EjecutarSinGancho)";
                Meta("GANCHOS", estadoGanchos);
            }
            ventana.Shown += delegate
            {
                try { AlMostrarse(conGancho); }
                catch (Exception error) { Fallo(error); }
            };
            RevisarPrimerPlano(GetForegroundWindow(), GetTickCount(), "lectura al arrancar");
            RevisarInyectores("al arrancar");
            Application.Run(ventana);
        }
        Cerrar();
        return 0;
    }

    static void AbrirRegistro(string carpeta, string proceso)
    {
        rutaFase = Path.Combine(carpeta, "fase.txt");
        rutaRegistro = Path.Combine(carpeta, "registro-" + DateTime.Now.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture) + ".tsv");
        // Con BOM: Get-Content de PowerShell 5.1 lee como ANSI un UTF-8 que no lo lleva.
        registro = new StreamWriter(new FileStream(rutaRegistro, FileMode.CreateNew, FileAccess.Write, FileShare.Read, 65536),
            new UTF8Encoding(true), 65536);
        reloj.Start();
        abiertaDesdeMs = reloj.ElapsedMilliseconds;
        tickReferencia = GetTickCount();
        utcReferencia = Ahora();
        // La cabecera va primero: Import-Csv de 5.1 sólo descarta UNA línea «#»
        // antes de ella y tomaría la segunda como nombres de columna.
        registro.WriteLine(string.Join("\t", COLUMNAS));
        Meta("INICIO", "Ventana de prueba de entrada de Luxy Remote. Registro " + rutaRegistro);
        Meta("PROCESO", proceso);
        Meta("LEYENDA", "fuente: ventana = mensaje que llegó a esta ventana; gancho = gancho global de bajo nivel, ve todas las ventanas; meta = anotación de la propia herramienta.");
        Meta("LEYENDA", "origen en ventana: INYECTADA = SendInput de un proceso sin UIAccess (Luxy Remote u otro); HARDWARE = dispositivo físico o proceso con UIAccess; SISTEMA, NO-DISPONIBLE, ERROR, SENDMESSAGE y SIN-LECTURA cuentan como otra.");
        Meta("LEYENDA", "origen en gancho: INYECTADA = bandera LLKHF_INJECTED o LLMHF_INJECTED (SendInput de cualquier proceso): también programas de control remoto, el teclado en pantalla y los que reescriben teclas. El gancho sólo escribe lo inyectado, sin decir qué tecla ni si iba con Alt; lo físico sólo lo cuenta y fecha la primera y la última de cada fase, por dispositivo.");
        Meta("LEYENDA", "INYECTORES: un cero vale aunque haya alguno abierto, que sólo podría añadir inyectadas. Una inyectada sólo se atribuye a Luxy Remote si la fase dice «ninguno» al empezar y al cerrar y en la prueba no hubo conexión de Escritorio remoto de Chrome (eventos chromoting).");
        Meta("LEYENDA", "origen_bucle = leído al sacar el mensaje de la cola; origen_despacho = leído en WndProc. tick = GetMessageTime o la hora del gancho, en ms desde el arranque de Windows; utc_evento = tick pasado a UTC con la fila RELOJ. Luxy Remote manda extrainfo 0.");
        Meta("LEYENDA", "utc = hora precisa del sistema (GetSystemTimePreciseAsFileTime) al ver el evento, nunca antes de su SendInput. utc_evento avanza a saltos de unos 15,6 ms: vale ±16 ms. Es el reloj del sobremesa: compárese sólo con horas tomadas en el sobremesa.");
        Meta("LEYENDA", "Ninguna celda lleva comillas dobles: van como \\x22. Léase línea a línea (Get-Content -Encoding UTF8 | ConvertFrom-Csv con tabulador) y compruébese que salen tantas filas como líneas menos la cabecera.");
        Meta("RELOJ", "referencia tick=" + tickReferencia.ToString(CultureInfo.InvariantCulture) + " utc=" + Utc(utcReferencia) +
            "; utc_evento = utc de referencia + (tick - tick de referencia) ms");
    }

    static Ventana Construir(string proceso)
    {
        Ventana ventana = new Ventana();
        ventanaPrincipal = ventana;
        ventana.Name = "ventana";
        ventana.Text = "Luxy · prueba de entrada en ventana de administrador";
        ventana.AutoScaleMode = AutoScaleMode.None;
        ventana.Font = new Font("Segoe UI", 10F);
        ventana.ClientSize = new Size(820, 850);
        ventana.StartPosition = FormStartPosition.Manual;
        Rectangle area = Screen.PrimaryScreen.WorkingArea;
        // Arriba queda libre el sitio del aviso de sesión de Luxy (session-indicator.ts:
        // 370 x 52 a 16 px del borde, siempre encima): taparía la X de esta ventana
        // con su botón «Cortar».
        const int SITIO_DEL_AVISO = 76;
        int altoMaximo = area.Height - SITIO_DEL_AVISO - 8;
        if (ventana.Height > altoMaximo)
        {
            ventana.AutoScrollMinSize = ventana.ClientSize;
            ventana.Height = altoMaximo;
        }
        // A la derecha, para que Luxy Studio quede a la vista a su izquierda.
        ventana.Location = new Point(Math.Max(area.Left, area.Right - ventana.Width - 16), area.Top + SITIO_DEL_AVISO);

        Rotulo datos = new Rotulo("rotulo-proceso");
        datos.SetBounds(16, 8, 788, 58);
        datos.Text = proceso + Environment.NewLine + "Registro: " + rutaRegistro;

        Rotulo aviso = new Rotulo("rotulo-aviso");
        aviso.SetBounds(16, 68, 788, 78);
        aviso.ForeColor = Color.DarkRed;
        aviso.Text = "No escribas ni pegues nada privado en esta ventana: lo que recibe queda anotado, caracteres incluidos. " +
            "De todo el escritorio, el gancho global anota cada entrada inyectada con su hora y, si es clic o rueda, dónde; nunca qué tecla. " +
            "De lo físico sólo cuenta cuántas hay en cada fase y la hora de la primera y la última. " +
            "Lo que hagas con un programa de control remoto, con el teclado en pantalla o con uno que reescriba teclas cuenta como inyectado: " +
            "no uses así este PC mientras la ventana esté abierta.";

        etiquetaFase = new Rotulo("rotulo-fase");
        etiquetaFase.SetBounds(16, 148, 788, 24);
        etiquetaFase.Font = new Font("Segoe UI", 11F, FontStyle.Bold);

        etiquetaPrimerPlano = new Rotulo("rotulo-primer-plano");
        etiquetaPrimerPlano.SetBounds(16, 174, 788, 24);
        etiquetaPrimerPlano.Font = new Font("Segoe UI", 10F, FontStyle.Bold);

        ZonaClic zona = new ZonaClic();
        zona.SetBounds(16, 202, 788, 130);
        zona.BackColor = Color.FromArgb(38, 52, 110);
        zona.Font = new Font("Segoe UI", 13F, FontStyle.Bold);

        Rotulo pista = new Rotulo("rotulo-pista");
        pista.SetBounds(16, 338, 788, 22);
        pista.Text = "Cuadro de texto: haz clic dentro y escribe la cadena de prueba de esta fase.";

        cuadro = new Cuadro();
        cuadro.Multiline = true;
        cuadro.AcceptsReturn = true;
        cuadro.AcceptsTab = true;
        cuadro.ScrollBars = ScrollBars.Vertical;
        // Sin Ctrl+V, Mayús+Insert ni menú: pegar metería en el registro el
        // portapapeles del sobremesa, que Luxy llena con la invitación de
        // emparejamiento, los recibos y lo que copie Daniel. Luxy Remote reenvía
        // Ctrl+V como teclas, así que un Ctrl+V del operador pegaría aquí.
        cuadro.ShortcutsEnabled = false;
        cuadro.SetBounds(16, 362, 788, 80);
        cuadro.Font = new Font("Consolas", 12F);

        etiquetaContadores = new Rotulo("rotulo-contadores");
        etiquetaContadores.SetBounds(16, 448, 788, 180);
        etiquetaContadores.Font = new Font("Consolas", 10F);

        etiquetaGancho = new Rotulo("rotulo-gancho");
        etiquetaGancho.SetBounds(16, 630, 788, 58);

        etiquetaUltimo = new Rotulo("rotulo-ultimo");
        etiquetaUltimo.SetBounds(16, 690, 788, 58);

        etiquetaInyectores = new Rotulo("rotulo-inyectores");
        etiquetaInyectores.SetBounds(16, 750, 788, 36);
        etiquetaInyectores.Font = new Font("Segoe UI", 9F, FontStyle.Bold);

        Rotulo leyenda = new Rotulo("rotulo-leyenda");
        leyenda.SetBounds(16, 790, 788, 52);
        leyenda.Font = new Font("Segoe UI", 9F);
        leyenda.Text = "iny = SendInput de un proceso sin UIAccess (Luxy Remote u otro) · hw = dispositivo físico o proceso con UIAccess · " +
            "otra = sistema, sin dato o SendMessage. «gancho iny» cuenta las inyectadas de todo el escritorio, en cualquier ventana. " +
            "De lo físico fuera de esta ventana, aquí sólo se ve si lo ha habido en la fase.";

        ventana.Controls.AddRange(new Control[] {
            datos, aviso, etiquetaFase, etiquetaPrimerPlano, zona, pista, cuadro, etiquetaContadores, etiquetaGancho, etiquetaUltimo,
            etiquetaInyectores, leyenda });

        System.Windows.Forms.Timer temporizador = new System.Windows.Forms.Timer();
        temporizador.Interval = 250;
        temporizador.Tick += delegate
        {
            // La caducidad, la primera y aparte: si escribir falla (disco lleno),
            // los ganchos se quitan igual.
            try { RevisarCaducidad(); } catch (Exception error) { Fallo(error); }
            try
            {
                LeerFase(false);
                VaciarGancho();
                RevisarPrimerPlano(GetForegroundWindow(), GetTickCount(), "sondeo");
                Asentar();
            }
            catch (Exception error) { Fallo(error); }
            // Aparte y al final: si escribir falla, la pantalla enseña «Errores anotados».
            try { Refrescar(true); } catch (Exception error) { Fallo(error); }
        };
        temporizador.Start();
        // FormClosed y no FormClosing: WM_QUERYENDSESSION lanza FormClosing
        // aunque el cierre de sesión se cancele y la ventana siga abierta.
        ventana.FormClosed += delegate
        {
            temporizador.Stop();
            try { Cerrar(); } catch (Exception error) { Fallo(error); }
        };
        Refrescar(true);
        return ventana;
    }

    // Anota el mensaje y, si es de rueda, marca que lo que llegue al padre
    // mientras dura base.WndProc es la copia que reenvía DefWindowProc.
    static bool Antes(string control, ref Message m)
    {
        Anotar(control, ref m);
        if (!EsRueda(m.Msg)) return false;
        profundidadRueda++;
        return true;
    }

    static void Anotar(string control, ref Message m)
    {
        try
        {
            if (m.Msg == WM_ACTIVATE)
            {
                Meta("ACTIVACION", control + " estado=" + (m.WParam.ToInt64() & 0xFFFF));
                return;
            }
            if (!EsEntrada(m.Msg)) return;
            Lectura despacho = Lectura.Ahora();
            uint enviado = InSendMessageEx(IntPtr.Zero);
            // El reenvío de DefWindowProc es un SendMessage del mismo hilo:
            // InSendMessageEx da 0 y sólo lo delata la profundidad.
            bool propagado = EsRueda(m.Msg) && profundidadRueda > 0 && enviado == 0;
            Evento evento;
            if (!propagado && pendiente != null && enviado == 0 && pendiente.Msg == m.Msg && pendiente.Hwnd == m.HWnd &&
                pendiente.W == m.WParam && pendiente.L == m.LParam)
            {
                evento = pendiente;
                pendiente = null;
            }
            else
            {
                Soltar();
                evento = Nuevo(ref m);
            }
            evento.Despacho = despacho;
            evento.Enviado = enviado;
            evento.Control = control;
            evento.Propagado = propagado;
            Registrar(evento);
        }
        catch (Exception error) { Fallo(error); }
    }

    // El mensaje retenido no llegó a ninguna ventana anotada: se apunta tal cual.
    static void Soltar()
    {
        if (pendiente == null) return;
        Evento evento = pendiente;
        pendiente = null;
        Control control = Control.FromHandle(evento.Hwnd);
        evento.Control = control != null && control.Name.Length > 0 ? control.Name : "hwnd 0x" + evento.Hwnd.ToInt64().ToString("X");
        Registrar(evento);
    }

    static Evento Nuevo(ref Message m)
    {
        Evento evento = new Evento();
        evento.Msg = m.Msg;
        evento.Hwnd = m.HWnd;
        evento.W = m.WParam;
        evento.L = m.LParam;
        evento.Utc = Ahora();
        evento.Ms = reloj.ElapsedMilliseconds;
        evento.Tick = unchecked((uint)GetMessageTime());
        evento.Extra = GetMessageExtraInfo().ToInt64();
        return evento;
    }

    static void Registrar(Evento evento)
    {
        if (cerrado) return;
        VaciarGancho();
        string nota = "";
        Lectura usada = evento.Despacho != null ? evento.Despacho : evento.Bucle;
        int indice = Indice(usada, evento.Enviado, evento.Extra);
        string origen = evento.Enviado != 0 ? "SENDMESSAGE" : (usada == null ? "SIN-LECTURA" : usada.Texto());
        bool discrepancia = evento.Bucle != null && evento.Despacho != null && evento.Bucle.Ok && evento.Despacho.Ok &&
            (evento.Bucle.Origen != evento.Despacho.Origen || evento.Bucle.Dispositivo != evento.Despacho.Dispositivo);
        if (discrepancia)
        {
            nota = Unir(nota, "DISCREPANCIA entre la lectura del bucle y la del despacho");
            if (!evento.Propagado) { ventanaFase.Discrepancias++; ventanaTotal.Discrepancias++; }
            // Para que un «cero inyectadas» no dependa de cuál de las dos se usa.
            if (evento.Enviado == 0 && (evento.Bucle.Origen == 2 || evento.Despacho.Origen == 2))
            {
                indice = evento.Extra != 0 ? INY_X : INY;
                origen = "INYECTADA";
                nota = Unir(nota, "cuenta como inyectada porque una de las dos lecturas lo es");
            }
        }
        // WM_CHAR no sale de la cola de entrada: lo publica TranslateMessage al
        // despachar su WM_KEYDOWN, que es justo el evento anterior de la misma ventana.
        if ((evento.Msg == WM_CHAR || evento.Msg == WM_SYSCHAR) && evento.Enviado == 0 && usada != null && usada.Ok &&
            usada.Origen == 0 && ultimaTecla != null && ultimoEventoVentana == ultimaTecla && ultimaTecla.Hwnd == evento.Hwnd)
        {
            indice = ultimaTecla.Indice;
            origen = ultimaTecla.Origen;
            nota = Unir(nota, "origen heredado de la fila " + ultimaTecla.Secuencia + " (" + NombreMensaje(ultimaTecla.Msg) +
                "): WM_CHAR lo publica TranslateMessage");
        }
        if (indice == INY_X) nota = Unir(nota, "extrainfo distinto de 0: Luxy Remote manda 0");
        if (evento.Propagado) nota = Unir(nota, "copia que DefWindowProc reenvía al padre: no se cuenta");
        evento.Indice = indice;
        evento.Origen = origen;
        if (!evento.Propagado)
        {
            Contabilizar(ventanaFase, ventanaTotal, evento.Msg, indice, EsTexto(evento.Msg, evento.W));
            ultimoEventoVentana = evento;
        }
        bool movimiento = EsMovimiento(evento.Msg);
        if (movimiento && indice == HW && !discrepancia)
        {
            Refrescar(false);  // el movimiento físico sólo se cuenta
            return;
        }
        Fila fila = new Fila();
        fila.Utc = evento.Utc;
        fila.Ms = evento.Ms;
        fila.Tick = evento.Tick.ToString(CultureInfo.InvariantCulture);
        fila.UtcEvento = Utc(UtcDeTick(evento.Tick));
        fila.Fuente = "ventana";
        fila.Control = evento.Control;
        fila.Mensaje = NombreMensaje(evento.Msg);
        fila.Detalle = Detalle(evento);
        fila.Dispositivo = usada != null && usada.Ok ? NombreDispositivo(usada.Dispositivo) : "-";
        fila.Origen = origen;
        fila.Bucle = evento.Bucle == null ? "no-cola" : evento.Bucle.Texto();
        fila.Despacho = evento.Despacho == null ? "no-despachado" : evento.Despacho.Texto();
        fila.Enviado = "0x" + evento.Enviado.ToString("X");
        fila.Extra = "0x" + evento.Extra.ToString("X");
        fila.Nota = nota;
        Volcar(fila);
        evento.Secuencia = secuencia;
        if (evento.Msg == WM_KEYDOWN || evento.Msg == WM_SYSKEYDOWN) ultimaTecla = evento;
        if (!movimiento)
            ultimo = Hora(evento.Utc) + " · " + evento.Control + " · " + fila.Mensaje + " · " + fila.Detalle + " · " + origen;
        Refrescar(false);
    }

    static void Contabilizar(Contadores enFase, Contadores enTotal, int msg, int indice, bool texto)
    {
        Sumar(enFase.Cualquiera, enTotal.Cualquiera, indice);
        if (EsClic(msg)) Sumar(enFase.Clics, enTotal.Clics, indice);
        else if (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN) Sumar(enFase.Teclas, enTotal.Teclas, indice);
        else if (msg == WM_CHAR || msg == WM_SYSCHAR) Sumar(enFase.Caracteres, enTotal.Caracteres, indice);
        else if (EsRueda(msg)) Sumar(enFase.Rueda, enTotal.Rueda, indice);
        else if (EsMovimiento(msg)) Sumar(enFase.Movimientos, enTotal.Movimientos, indice);
        if (texto) Sumar(enFase.Texto, enTotal.Texto, indice);
    }

    static void Sumar(int[] enFase, int[] enTotal, int indice)
    {
        enFase[indice]++;
        enTotal[indice]++;
    }

    static int Indice(Lectura lectura, uint enviado, long extra)
    {
        if (enviado != 0 || lectura == null || !lectura.Ok) return OTRA;
        if (lectura.Origen == 2) return extra != 0 ? INY_X : INY;
        if (lectura.Origen == 1) return HW;
        return OTRA;
    }

    static void InstalarGanchos()
    {
        IntPtr modulo = GetModuleHandle(null);
        procTeclado = GanchoTeclado;
        procRaton = GanchoRaton;
        procPrimerPlano = EventoPrimerPlano;
        ganchoTeclado = SetWindowsHookEx(WH_KEYBOARD_LL, procTeclado, modulo, 0);
        string teclado = ganchoTeclado != IntPtr.Zero ? "activo" : "ERROR " + Marshal.GetLastWin32Error();
        ganchoRaton = SetWindowsHookEx(WH_MOUSE_LL, procRaton, modulo, 0);
        string raton = ganchoRaton != IntPtr.Zero ? "activo" : "ERROR " + Marshal.GetLastWin32Error();
        ganchoPrimerPlano = SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, IntPtr.Zero, procPrimerPlano, 0, 0, WINEVENT_OUTOFCONTEXT);
        string primerPlano = ganchoPrimerPlano != IntPtr.Zero ? "activo" : "ERROR (queda el sondeo)";
        ganchoInstalado = ganchoTeclado != IntPtr.Zero || ganchoRaton != IntPtr.Zero;
        ganchosPuestos = ganchoInstalado;
        estadoGanchos = "teclado " + teclado + " · ratón " + raton + " · primer plano " + primerPlano +
            " · la ventana se cierra sola a las " +
            Hora(Ahora().AddMilliseconds(Math.Max(0, CADUCIDAD_MS - (reloj.ElapsedMilliseconds - abiertaDesdeMs)))) + " hora local";
        Meta("GANCHOS", estadoGanchos);
    }

    // Al mostrarse, con el bucle de mensajes ya en marcha. La consola se lanza
    // oculta, y Windows puede aplicar ese «oculta» al primer ShowWindow del
    // proceso, que es el de esta ventana: el segundo ya lo respeta. Sin ventana a
    // la vista no hay ganchos: nadie vería el aviso rojo ni podría cerrarla.
    static void AlMostrarse(bool conGancho)
    {
        IntPtr hwnd = ventanaPrincipal.Handle;
        if (!IsWindowVisible(hwnd)) ShowWindow(hwnd, SW_SHOWNORMAL);
        if (IsWindowVisible(hwnd))
        {
            if (conGancho) InstalarGanchos();
            return;
        }
        errores++;
        Meta("ERROR", "la ventana no se ve");
        if (!conGancho) return;
        estadoGanchos = "no instalados: la ventana no se ve";
        Meta("GANCHOS", estadoGanchos);
        Refrescar(true);
    }

    static void QuitarGanchos()
    {
        // Primero se quitan los tres: anotar un fallo escribe en disco, puede
        // lanzar, y no debe dejar ningún gancho puesto.
        bool habia = ganchoTeclado != IntPtr.Zero || ganchoRaton != IntPtr.Zero || ganchoPrimerPlano != IntPtr.Zero;
        bool teclado = ganchoTeclado == IntPtr.Zero || UnhookWindowsHookEx(ganchoTeclado);
        bool raton = ganchoRaton == IntPtr.Zero || UnhookWindowsHookEx(ganchoRaton);
        bool primerPlano = ganchoPrimerPlano == IntPtr.Zero || UnhookWinEvent(ganchoPrimerPlano);
        ganchoTeclado = IntPtr.Zero;
        ganchoRaton = IntPtr.Zero;
        ganchoPrimerPlano = IntPtr.Zero;
        ganchosPuestos = false;
        if (!habia) return;
        estadoGanchos = "quitados a las " + Hora(Ahora()) + " hora local";
        if (!teclado) { errores++; Meta("ERROR", "no se pudo quitar el gancho de teclado"); }
        if (!raton) { errores++; Meta("ERROR", "no se pudo quitar el gancho de ratón"); }
        if (!primerPlano) { errores++; Meta("ERROR", "no se pudo quitar el gancho de primer plano"); }
    }

    // A los CADUCIDAD_MS de abrirse, con ganchos o sin ellos, la ventana se cierra.
    // Primero el cierre y los ganchos; escribir, que puede fallar, después. Con el
    // cierre ya pedido, Cerrar quita los ganchos aunque lo de en medio falle.
    static void RevisarCaducidad()
    {
        if (caducada || reloj.ElapsedMilliseconds - abiertaDesdeMs < CADUCIDAD_MS) return;
        caducada = true;
        bool hay = ventanaPrincipal != null && ventanaPrincipal.IsHandleCreated;
        if (hay) ventanaPrincipal.BeginInvoke(new MethodInvoker(ventanaPrincipal.Close));
        QuitarGanchos();
        VaciarGancho();
        if (ganchoInstalado)
        {
            estadoGanchos = "retirado por caducidad a los " + (CADUCIDAD_MS / 60000) + " min de abrirse, a las " + Hora(Ahora()) +
                " hora local; desde entonces el gancho no mide nada";
            Meta("GANCHOS", estadoGanchos);
        }
        if (hay) Meta("CIERRE", "caducidad: " + (CADUCIDAD_MS / 60000) + " min desde que se abrió; la ventana se cierra sola");
        Refrescar(true);
    }

    static IntPtr GanchoTeclado(int codigo, IntPtr wParam, IntPtr lParam)
    {
        if (codigo >= 0)
        {
            try
            {
                DatosTecladoLL d = (DatosTecladoLL)Marshal.PtrToStructure(lParam, typeof(DatosTecladoLL));
                AnotarGancho(true, wParam.ToInt32(), (d.Flags & LLKHF_INJECTED) != 0, (d.Flags & LLKHF_LOWER_IL_INJECTED) != 0,
                    d.Vk == VK_PACKET, d.Time, d.Extra.ToInt64(), 0, 0, 0);
            }
            catch (Exception error) { erroresGancho++; ultimoErrorGancho = error.GetType().Name + ": " + error.Message; }
        }
        return CallNextHookEx(ganchoTeclado, codigo, wParam, lParam);
    }

    static IntPtr GanchoRaton(int codigo, IntPtr wParam, IntPtr lParam)
    {
        if (codigo >= 0)
        {
            try
            {
                DatosRatonLL d = (DatosRatonLL)Marshal.PtrToStructure(lParam, typeof(DatosRatonLL));
                AnotarGancho(false, wParam.ToInt32(), (d.Flags & LLMHF_INJECTED) != 0, (d.Flags & LLMHF_LOWER_IL_INJECTED) != 0,
                    false, d.Time, d.Extra.ToInt64(), d.X, d.Y, d.Datos);
            }
            catch (Exception error) { erroresGancho++; ultimoErrorGancho = error.GetType().Name + ": " + error.Message; }
        }
        return CallNextHookEx(ganchoRaton, codigo, wParam, lParam);
    }

    // Corre dentro del gancho: sólo cuenta y encola. Escribir lo hace VaciarGancho.
    static void AnotarGancho(bool teclado, int msg, bool inyectada, bool bajaIntegridad, bool texto, uint tick, long extra,
        int x, int y, uint datos)
    {
        if (cerrado) return;
        int indice = inyectada ? (extra != 0 ? INY_X : INY) : HW;
        Contabilizar(ganchoFase, ganchoTotal, msg, indice, texto && (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN));
        DateTime ahora = Ahora();
        int dispositivo = teclado ? TECLADO : RATON;
        if (!inyectada)
        {
            // Lo físico sólo se cuenta y se fecha por fase, sin qué ni dónde.
            if (primeraFisicaFase[dispositivo] == DateTime.MinValue) primeraFisicaFase[dispositivo] = ahora;
            ultimaFisicaFase[dispositivo] = ahora;
            return;
        }
        ultimaInyectadaUtc = ahora;
        hayInyectadaGancho = true;
        if (primeraInyectadaFase[dispositivo] == DateTime.MinValue) primeraInyectadaFase[dispositivo] = ahora;
        ultimaInyectadaFase[dispositivo] = ahora;
        if (colaGancho.Count >= TOPE_COLA_GANCHO)
        {
            descartadosGancho++;
            return;
        }
        EventoGancho evento = new EventoGancho();
        evento.Teclado = teclado;
        evento.Msg = msg;
        evento.Texto = texto;
        evento.BajaIntegridad = bajaIntegridad;
        evento.Tick = tick;
        evento.Extra = extra;
        evento.X = x;
        evento.Y = y;
        evento.Datos = datos;
        evento.Utc = ultimaInyectadaUtc;
        evento.Ms = reloj.ElapsedMilliseconds;
        evento.Fase = fase;
        colaGancho.Add(evento);
    }

    static void VaciarGancho()
    {
        if (cerrado)
        {
            colaGancho.Clear();
            return;
        }
        if (colaGancho.Count > 0)
        {
            int cuantos = Math.Min(colaGancho.Count, LOTE_GANCHO);
            EventoGancho[] lote = colaGancho.GetRange(0, cuantos).ToArray();
            colaGancho.RemoveRange(0, cuantos);  // el resto, en la pasada siguiente
            foreach (EventoGancho evento in lote)
            {
                Fila fila = new Fila();
                fila.Utc = evento.Utc;
                fila.Ms = evento.Ms;
                fila.Tick = evento.Tick.ToString(CultureInfo.InvariantCulture);
                fila.UtcEvento = Utc(UtcDeTick(evento.Tick));
                fila.Fase = evento.Fase;
                fila.Fuente = "gancho";
                // WM_SYSKEY* delataría Alt o F10: sólo se dice si se pulsó o se soltó.
                fila.Mensaje = NombreMensaje(evento.Msg == WM_SYSKEYDOWN ? WM_KEYDOWN : evento.Msg == WM_SYSKEYUP ? WM_KEYUP : evento.Msg);
                fila.Detalle = DetalleGancho(evento);
                fila.Dispositivo = evento.Teclado ? "teclado" : "raton";
                fila.Origen = "INYECTADA";
                fila.Extra = "0x" + evento.Extra.ToString("X");
                string nota = evento.BajaIntegridad ? "inyectada desde un proceso de integridad más baja" : "";
                if (evento.Extra != 0) nota = Unir(nota, "extrainfo distinto de 0: Luxy Remote manda 0");
                fila.Nota = nota;
                Volcar(fila);
            }
        }
        if (descartadosGancho != descartadosAnotados)
        {
            errores++;
            Meta("ERROR", "gancho: " + (descartadosGancho - descartadosAnotados) + " entradas inyectadas sin fila por el tope de " +
                TOPE_COLA_GANCHO + "; sí están en los contadores");
            descartadosAnotados = descartadosGancho;
        }
        if (erroresGancho != erroresGanchoAnotados)
        {
            errores++;
            Meta("ERROR", "gancho: " + (erroresGancho - erroresGanchoAnotados) + " errores; el último, " + ultimoErrorGancho);
            erroresGanchoAnotados = erroresGancho;
        }
    }

    static void EventoPrimerPlano(IntPtr gancho, uint evento, IntPtr hwnd, int objeto, int hijo, uint hilo, uint tiempo)
    {
        try { RevisarPrimerPlano(hwnd, tiempo, "EVENT_SYSTEM_FOREGROUND"); }
        catch (Exception error) { Fallo(error); }
    }

    // El teclado va a la ventana de primer plano: un «cero» de esta ventana
    // sólo vale para los intentos hechos mientras lo era.
    static void RevisarPrimerPlano(IntPtr hwnd, uint tick, string via)
    {
        if (cerrado) return;
        if (primerPlanoConocido && hwnd == ultimoPrimerPlano) return;
        primerPlanoConocido = true;
        ultimoPrimerPlano = hwnd;
        cambiosPrimerPlano++;
        Soltar();
        VaciarGancho();
        textoPrimerPlano = DescribirVentana(hwnd);
        Fila fila = new Fila();
        fila.Mensaje = "PRIMER-PLANO";
        fila.Detalle = textoPrimerPlano;
        fila.Tick = tick.ToString(CultureInfo.InvariantCulture);
        fila.UtcEvento = Utc(UtcDeTick(tick));
        fila.Nota = "detectado por " + via;
        Volcar(fila);
        Asentar();
        Refrescar(true);
    }

    static string DescribirVentana(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return "ninguna";
        if (EsEstaVentana(hwnd)) return "ESTA VENTANA";
        uint pid;
        GetWindowThreadProcessId(hwnd, out pid);
        string nombre = "?";
        try
        {
            using (Process proceso = Process.GetProcessById((int)pid)) nombre = proceso.ProcessName;
        }
        catch (ArgumentException) { }
        catch (InvalidOperationException) { }
        return "otra ventana · proceso " + nombre + " · pid " + pid + " · hwnd 0x" + hwnd.ToInt64().ToString("X");
    }

    static bool EsEstaVentana(IntPtr hwnd)
    {
        return ventanaPrincipal != null && ventanaPrincipal.IsHandleCreated && hwnd == ventanaPrincipal.Handle;
    }

    static void LeerFase(bool alArrancar)
    {
        string nueva;
        DateTime escrito;
        try
        {
            if (!File.Exists(rutaFase)) return;
            using (FileStream archivo = new FileStream(rutaFase, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (StreamReader lector = new StreamReader(archivo, Encoding.UTF8, true))
            {
                nueva = Recortar(Plano(lector.ReadToEnd()).Trim(), 120);
            }
            escrito = File.GetLastWriteTimeUtc(rutaFase);
        }
        catch (IOException) { return; }
        catch (UnauthorizedAccessException) { return; }
        if (nueva.Length == 0 || nueva == fase) return;
        // «fin»: el cierre se pide antes de escribir nada. Si escribir falla
        // (disco lleno), la ventana se cierra igual y, al cerrarse, quita los
        // ganchos. BeginInvoke lo deja para después de este manejador: en medio,
        // el cierre liberaría los controles.
        bool fin = !alArrancar && string.Equals(nueva, "fin", StringComparison.OrdinalIgnoreCase) &&
            ventanaPrincipal != null && ventanaPrincipal.IsHandleCreated;
        if (fin) ventanaPrincipal.BeginInvoke(new MethodInvoker(ventanaPrincipal.Close));
        Soltar();
        VaciarGancho();
        CerrarFase();
        ventanaFase = new Contadores();
        ganchoFase = new Contadores();
        cambiosPrimerPlano = 0;
        for (int dispositivo = 0; dispositivo < 2; dispositivo++)
        {
            primeraFisicaFase[dispositivo] = DateTime.MinValue;
            ultimaFisicaFase[dispositivo] = DateTime.MinValue;
            primeraInyectadaFase[dispositivo] = DateTime.MinValue;
            ultimaInyectadaFase[dispositivo] = DateTime.MinValue;
        }
        fase = nueva;
        Meta("FASE", nueva + " · fase.txt escrito " + Utc(escrito) + (alArrancar ? " · ya existía al arrancar la ventana" : ""));
        AnotarReloj();
        RevisarInyectores("al empezar la fase");
        if (fin) Meta("CIERRE", "fase fin: la ventana se cierra como con su X");
        Refrescar(true);
    }

    // Un par nuevo (tick, hora) en cada fase deja ver un salto del reloj del
    // sistema durante la prueba.
    static void AnotarReloj()
    {
        uint tick = GetTickCount();
        DateTime ahora = Ahora();
        Meta("RELOJ", "tick=" + tick.ToString(CultureInfo.InvariantCulture) + " utc=" + Utc(ahora) + " · utc_evento de ese tick " +
            Utc(UtcDeTick(tick)) + " · diferencia " + (ahora - UtcDeTick(tick)).TotalMilliseconds.ToString("0.0", CultureInfo.InvariantCulture) + " ms");
    }

    // Otro programa que inyecte con SendInput sale igual que Luxy Remote en las
    // dos fuentes. Un cero vale aunque haya alguno abierto: sólo podría añadir
    // inyectadas. Lo que no vale entonces es atribuir a Luxy una inyectada. Por
    // eso se mira al empezar y al cerrar cada fase; uno que se abra y se cierre en
    // medio no deja rastro aquí.
    static void RevisarInyectores(string cuando)
    {
        List<string> abiertos = new List<string>();
        int[] veces = new int[INYECTORES.Length];
        Process[] procesos = Process.GetProcesses();
        try
        {
            foreach (Process proceso in procesos)
            {
                string nombre;
                try { nombre = proceso.ProcessName; }
                catch (InvalidOperationException) { continue; }
                for (int i = 0; i < INYECTORES.Length; i++)
                {
                    if (!string.Equals(nombre, INYECTORES[i], StringComparison.OrdinalIgnoreCase)) continue;
                    veces[i]++;
                    abiertos.Add(nombre + " (pid " + proceso.Id.ToString(CultureInfo.InvariantCulture) + ")");
                }
            }
        }
        finally
        {
            foreach (Process proceso in procesos) proceso.Dispose();
        }
        // En pantalla, agrupados, sin pid y en el orden de INYECTORES, para que
        // quepan: el primero, Escritorio remoto de Chrome.
        List<string> cortos = new List<string>();
        for (int i = 0; i < INYECTORES.Length; i++)
        {
            if (veces[i] > 0) cortos.Add(INYECTORES[i] + (veces[i] > 1 ? " ×" + veces[i].ToString(CultureInfo.InvariantCulture) : ""));
        }
        inyectoresPantalla = cortos.Count == 0 ? "ninguno" : string.Join(", ", cortos.ToArray());
        abiertos.Sort(StringComparer.OrdinalIgnoreCase);
        Meta("INYECTORES", cuando + " · otros programas que pueden inyectar entrada, abiertos: " +
            (abiertos.Count == 0 ? "ninguno" : string.Join(", ", abiertos.ToArray())) +
            " · se buscan: " + string.Join(", ", INYECTORES));
    }

    static void CerrarFase()
    {
        RevisarInyectores("al cerrar la fase");
        Meta("RESUMEN-FASE", fase + " · ventana: " + ventanaFase.Resumen(false));
        Meta("RESUMEN-FASE-GANCHO", fase + " · " + ResumenGancho(ganchoFase, true));
        Meta("PRIMER-PLANO-FASE", fase + " · al cerrar la fase: " + DescribirVentana(GetForegroundWindow()) +
            " · cambios durante la fase: " + cambiosPrimerPlano);
        AnotarTexto("TEXTO");
    }

    // Sin gancho, sus contadores a cero no significan «cero inyectadas»: se dice que no se midió.
    static string ResumenGancho(Contadores contadores, bool conVida)
    {
        if (!ganchoInstalado) return "gancho global: NO MEDIDO (" + estadoGanchos + ")";
        string texto = "gancho global (" + estadoGanchos + "): " + contadores.Resumen(true);
        if (conVida) texto += Vida("teclado", TECLADO) + Vida("ratón", RATON);
        return texto;
    }

    static string Vida(string nombre, int dispositivo)
    {
        return " · " + nombre + ": inyectada primera " + UtcODash(primeraInyectadaFase[dispositivo]) + ", última " +
            UtcODash(ultimaInyectadaFase[dispositivo]) + "; física primera " + UtcODash(primeraFisicaFase[dispositivo]) +
            ", última " + UtcODash(ultimaFisicaFase[dispositivo]) +
            (ultimaFisicaFase[dispositivo] == DateTime.MinValue
                ? " (sin entrada física de " + nombre + " en la fase: nada prueba que su gancho siguiera vivo)" : "");
    }

    // Sin recortar, para que la cadena de prueba se pueda buscar entera; y en
    // cada cambio de fase, para que esté aunque la ventana siga abierta o muera.
    static void AnotarTexto(string tipo)
    {
        string contenido;
        try { contenido = cuadro == null ? "" : cuadro.Text; }
        catch (Exception error) { contenido = "(no se pudo leer: " + error.GetType().Name + ")"; }
        Fila fila = new Fila();
        fila.Mensaje = tipo;
        fila.Detalle = Escapar(contenido);
        fila.Nota = contenido.Length + " caracteres en el cuadro; escapados \\t \\r \\n \\\\, la comilla doble como \\x22 y los demás de control como \\xNN";
        Volcar(fila);
    }

    static void Cerrar()
    {
        if (cerrado || registro == null) return;
        try
        {
            QuitarGanchos();
            Soltar();
            // Entera, no un lote: con los ganchos ya quitados nadie espera a este
            // hilo, y lo que quedase en la cola se perdería sin avisar.
            do { VaciarGancho(); } while (colaGancho.Count > 0);
            CerrarFase();
            Meta("RESUMEN-TOTAL", "ventana: " + ventanaTotal.Resumen(false));
            Meta("RESUMEN-TOTAL-GANCHO", ResumenGancho(ganchoTotal, false));
            AnotarTexto("TEXTO-FINAL");
            Meta("FIN", "errores anotados: " + errores);
        }
        finally
        {
            cerrado = true;
            registro.Dispose();
        }
    }

    static void Refrescar(bool forzar)
    {
        if (etiquetaFase == null) return;
        long ahora = reloj.ElapsedMilliseconds;
        if (!forzar && ahora - ultimoRefresco < 100) return;
        ultimoRefresco = ahora;
        etiquetaFase.Text = "Fase: " + fase;
        etiquetaPrimerPlano.Text = "Primer plano: " + textoPrimerPlano;
        etiquetaPrimerPlano.ForeColor = EsEstaVentana(ultimoPrimerPlano) ? Color.DarkGreen : Color.DarkRed;
        etiquetaContadores.Text = Tabla();
        etiquetaGancho.Text = EstadoGancho();
        etiquetaUltimo.Text = "Último en esta ventana: " + ultimo +
            (errores > 0 ? Environment.NewLine + "Errores anotados: " + errores + " (ver el registro)" : "");
        etiquetaInyectores.Text = "Otros programas que pueden inyectar entrada, abiertos: " + inyectoresPantalla;
        etiquetaInyectores.ForeColor = inyectoresPantalla == "ninguno" ? Color.DarkGreen : Color.DarkRed;
    }

    static string Tabla()
    {
        // Sin columna para lo físico del gancho: en pantalla sólo se dice si lo ha
        // habido (EstadoGancho). Los números quedan en el registro.
        const string formato = "{0,-19}{1,12}{2,6}{3,6}{4,14}";
        StringBuilder texto = new StringBuilder();
        texto.AppendLine(string.Format(CultureInfo.InvariantCulture, formato, "esta fase", "ventana iny", "hw", "otra", "gancho iny"));
        Contadores gancho = ganchosPuestos ? ganchoFase : null;  // sin gancho, o ya quitado, «-»: no es un cero
        FilaTabla(texto, formato, "cualquiera", ventanaFase.Cualquiera, gancho == null ? null : gancho.Cualquiera);
        FilaTabla(texto, formato, "clics", ventanaFase.Clics, gancho == null ? null : gancho.Clics);
        FilaTabla(texto, formato, "teclas", ventanaFase.Teclas, gancho == null ? null : gancho.Teclas);
        FilaTabla(texto, formato, "texto VK_PACKET", ventanaFase.Texto, gancho == null ? null : gancho.Texto);
        FilaTabla(texto, formato, "caracteres", ventanaFase.Caracteres, null);
        FilaTabla(texto, formato, "rueda", ventanaFase.Rueda, gancho == null ? null : gancho.Rueda);
        FilaTabla(texto, formato, "movimientos", ventanaFase.Movimientos, gancho == null ? null : gancho.Movimientos);
        texto.AppendLine("desde el inicio: ventana iny=" + Iny(ventanaTotal.Cualquiera) + " hw=" + ventanaTotal.Cualquiera[HW] +
            " otra=" + ventanaTotal.Cualquiera[OTRA] + " · gancho " +
            (ganchosPuestos ? "iny=" + Iny(ganchoTotal.Cualquiera) : ganchoInstalado ? "ya quitado" : "no medido"));
        texto.Append("inyectadas con extrainfo≠0 (no son de Luxy): ventana " + ventanaTotal.Cualquiera[INY_X] + " · gancho " +
            (ganchosPuestos ? ganchoTotal.Cualquiera[INY_X].ToString(CultureInfo.InvariantCulture) : "-") +
            " · discrepancias bucle/despacho: " + ventanaTotal.Discrepancias);
        return texto.ToString();
    }

    static void FilaTabla(StringBuilder texto, string formato, string nombre, int[] ventana, int[] gancho)
    {
        texto.AppendLine(string.Format(CultureInfo.InvariantCulture, formato, nombre, Iny(ventana), ventana[HW], ventana[OTRA],
            gancho == null ? "-" : Iny(gancho).ToString(CultureInfo.InvariantCulture)));
    }

    static int Iny(int[] v)
    {
        return v[INY] + v[INY_X];
    }

    static string EstadoGancho()
    {
        string texto = "Gancho global: " + estadoGanchos;
        if (!ganchoInstalado) return texto;
        // Sólo sí o no: cuántas teclas y cuándo, en otro programa, no es asunto de
        // quien mire esta pantalla, aquí o por el visor del portátil.
        texto += Environment.NewLine + "Física vista en esta fase: teclado " + VistaEnFase(TECLADO) + " · ratón " + VistaEnFase(RATON) +
            " · última inyectada " + (hayInyectadaGancho ? Hora(ultimaInyectadaUtc) : "ninguna");
        if (descartadosGancho > 0) texto += " · " + descartadosGancho + " inyectadas sin fila por el tope";
        if (erroresGancho > 0) texto += " · errores del gancho: " + erroresGancho;
        return texto;
    }

    static string VistaEnFase(int dispositivo)
    {
        return primeraFisicaFase[dispositivo] == DateTime.MinValue ? "no" : "sí";
    }

    static void Volcar(Fila fila)
    {
        if (cerrado || registro == null) return;
        secuencia++;
        string[] campos = new string[] {
            secuencia.ToString(CultureInfo.InvariantCulture), Utc(fila.Utc), Hora(fila.Utc),
            (fila.Ms >= 0 ? fila.Ms : reloj.ElapsedMilliseconds).ToString(CultureInfo.InvariantCulture),
            fila.Tick, fila.UtcEvento, fila.Fase != null ? fila.Fase : fase, fila.Fuente, fila.Control, fila.Mensaje,
            fila.Detalle, fila.Dispositivo, fila.Origen, fila.Bucle, fila.Despacho, fila.Enviado, fila.Extra, fila.Nota };
        for (int i = 0; i < campos.Length; i++)
        {
            string campo = campos[i] == null ? "" : Celda(campos[i]);
            campos[i] = campo.Length == 0 ? "-" : campo;
        }
        registro.WriteLine(string.Join("\t", campos));
        if (reloj.ElapsedMilliseconds - ultimoAsiento >= ASIENTO_MS) Asentar();
    }

    static void Asentar()
    {
        if (cerrado || registro == null) return;
        registro.Flush();
        ultimoAsiento = reloj.ElapsedMilliseconds;
    }

    static void Meta(string tipo, string texto)
    {
        Fila fila = new Fila();
        fila.Mensaje = tipo;
        fila.Detalle = texto;
        Volcar(fila);
        Asentar();
    }

    static void Fallo(Exception error)
    {
        errores++;
        try { Meta("ERROR", Recortar(error.GetType().Name + ": " + error.Message, 300)); } catch (Exception) { }
    }

    static void EscribirError(string carpeta, string texto)
    {
        try
        {
            string ruta = Path.Combine(carpeta, "error-" + DateTime.Now.ToString("yyyyMMdd-HHmmss-fff", CultureInfo.InvariantCulture) + ".txt");
            File.WriteAllText(ruta, texto, new UTF8Encoding(true));
        }
        catch (Exception) { }
    }

    static DateTime UtcDeTick(uint tick)
    {
        return utcReferencia.AddMilliseconds(unchecked((int)(tick - tickReferencia)));
    }

    static bool EsEntrada(int msg)
    {
        return (msg >= 0x0100 && msg <= 0x0109) || (msg >= 0x0200 && msg <= 0x020E) || (msg >= 0x00A0 && msg <= 0x00AD);
    }

    static bool EsMovimiento(int msg)
    {
        return msg == WM_MOUSEMOVE || msg == WM_NCMOUSEMOVE;
    }

    static bool EsRueda(int msg)
    {
        return msg == WM_MOUSEWHEEL || msg == WM_MOUSEHWHEEL;
    }

    static bool EsTexto(int msg, IntPtr w)
    {
        return (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN) && (w.ToInt64() & 0xFFFF) == VK_PACKET;
    }

    static bool EsClic(int msg)
    {
        switch (msg)
        {
            case 0x0201: case 0x0203: case 0x0204: case 0x0206: case 0x0207: case 0x0209: case 0x020B: case 0x020D:
            case 0x00A1: case 0x00A3: case 0x00A4: case 0x00A6: case 0x00A7: case 0x00A9: case 0x00AB: case 0x00AD:
                return true;
            default:
                return false;
        }
    }

    static string NombreMensaje(int msg)
    {
        switch (msg)
        {
            case 0x0100: return "WM_KEYDOWN";
            case 0x0101: return "WM_KEYUP";
            case 0x0102: return "WM_CHAR";
            case 0x0103: return "WM_DEADCHAR";
            case 0x0104: return "WM_SYSKEYDOWN";
            case 0x0105: return "WM_SYSKEYUP";
            case 0x0106: return "WM_SYSCHAR";
            case 0x0107: return "WM_SYSDEADCHAR";
            case 0x0109: return "WM_UNICHAR";
            case 0x0200: return "WM_MOUSEMOVE";
            case 0x0201: return "WM_LBUTTONDOWN";
            case 0x0202: return "WM_LBUTTONUP";
            case 0x0203: return "WM_LBUTTONDBLCLK";
            case 0x0204: return "WM_RBUTTONDOWN";
            case 0x0205: return "WM_RBUTTONUP";
            case 0x0206: return "WM_RBUTTONDBLCLK";
            case 0x0207: return "WM_MBUTTONDOWN";
            case 0x0208: return "WM_MBUTTONUP";
            case 0x0209: return "WM_MBUTTONDBLCLK";
            case 0x020A: return "WM_MOUSEWHEEL";
            case 0x020B: return "WM_XBUTTONDOWN";
            case 0x020C: return "WM_XBUTTONUP";
            case 0x020D: return "WM_XBUTTONDBLCLK";
            case 0x020E: return "WM_MOUSEHWHEEL";
            case 0x00A0: return "WM_NCMOUSEMOVE";
            case 0x00A1: return "WM_NCLBUTTONDOWN";
            case 0x00A2: return "WM_NCLBUTTONUP";
            case 0x00A3: return "WM_NCLBUTTONDBLCLK";
            case 0x00A4: return "WM_NCRBUTTONDOWN";
            case 0x00A5: return "WM_NCRBUTTONUP";
            case 0x00A6: return "WM_NCRBUTTONDBLCLK";
            case 0x00A7: return "WM_NCMBUTTONDOWN";
            case 0x00A8: return "WM_NCMBUTTONUP";
            case 0x00A9: return "WM_NCMBUTTONDBLCLK";
            case 0x00AB: return "WM_NCXBUTTONDOWN";
            case 0x00AC: return "WM_NCXBUTTONUP";
            case 0x00AD: return "WM_NCXBUTTONDBLCLK";
            default: return "0x" + msg.ToString("X4");
        }
    }

    static string Detalle(Evento evento)
    {
        long w = evento.W.ToInt64(), l = evento.L.ToInt64();
        int msg = evento.Msg;
        string x = ((short)(l & 0xFFFF)).ToString(CultureInfo.InvariantCulture);
        string y = ((short)((l >> 16) & 0xFFFF)).ToString(CultureInfo.InvariantCulture);
        if (msg == WM_KEYDOWN || msg == WM_KEYUP || msg == WM_SYSKEYDOWN || msg == WM_SYSKEYUP)
        {
            int vk = (int)(w & 0xFFFF);
            string nombre = vk == VK_PACKET ? "VK_PACKET, texto Unicode" : ((Keys)vk).ToString();
            return "vk=0x" + vk.ToString("X2") + " (" + nombre + ") scan=0x" + ((l >> 16) & 0xFF).ToString("X2") +
                " ext=" + ((l >> 24) & 1) + " rep=" + (l & 0xFFFF);
        }
        if (msg >= 0x0102 && msg <= 0x0109)
            return Caracter(w & 0xFFFFFFFF);
        if (msg >= 0x00A0 && msg <= 0x00AD)
            return "hit=" + w + " x=" + x + " y=" + y + " (pantalla)";
        if (EsRueda(msg))
            return "delta=" + (short)((w >> 16) & 0xFFFF) + " x=" + x + " y=" + y + " (pantalla)";
        if (msg == WM_XBUTTONDOWN || msg == WM_XBUTTONUP || msg == WM_XBUTTONDBLCLK)
            return "boton=X" + ((w >> 16) & 0xFFFF) + " x=" + x + " y=" + y;
        return "x=" + x + " y=" + y + " botones=0x" + (w & 0xFFFF).ToString("X");
    }

    static string DetalleGancho(EventoGancho evento)
    {
        if (evento.Teclado)
            return evento.Texto ? "VK_PACKET: texto Unicode (no se anota el carácter)" : "tecla (no se anota cuál)";
        if (EsMovimiento(evento.Msg)) return "movimiento (no se anota dónde)";
        string posicion = "x=" + evento.X + " y=" + evento.Y + " (coordenadas del gancho)";
        if (EsRueda(evento.Msg)) return "delta=" + (short)((evento.Datos >> 16) & 0xFFFF) + " " + posicion;
        if (evento.Msg == WM_XBUTTONDOWN || evento.Msg == WM_XBUTTONUP) return "boton=X" + ((evento.Datos >> 16) & 0xFFFF) + " " + posicion;
        return posicion;
    }

    static string Caracter(long codigo)
    {
        string texto = "U+" + codigo.ToString("X4");
        if (codigo >= 0x20 && codigo <= 0xFFFF && codigo != 0x7F)
        {
            char c = (char)codigo;
            if (!char.IsControl(c) && !char.IsSurrogate(c)) return texto + " «" + c.ToString() + "»";
        }
        return texto;
    }

    static string NombreOrigen(uint origen)
    {
        switch (origen)
        {
            case 0: return "NO-DISPONIBLE";
            case 1: return "HARDWARE";
            case 2: return "INYECTADA";
            case 4: return "SISTEMA";
            default: return "0x" + origen.ToString("X");
        }
    }

    static string NombreDispositivo(uint dispositivo)
    {
        switch (dispositivo)
        {
            case 0: return "no-disponible";
            case 1: return "teclado";
            case 2: return "raton";
            case 4: return "tactil";
            case 8: return "lapiz";
            case 0x10: return "panel-tactil";
            default: return "0x" + dispositivo.ToString("X");
        }
    }

    static string DatosDelProceso()
    {
        StringBuilder texto = new StringBuilder();
        uint pid = GetCurrentProcessId();
        texto.Append("PID ").Append(pid);
        IntPtr token;
        if (OpenProcessToken(GetCurrentProcess(), 0x0008, out token))
        {
            try
            {
                int rid = Integridad(token);
                texto.Append(" · integridad ").Append(NombreIntegridad(rid)).Append(" (0x").Append(rid.ToString("X4")).Append(")");
                texto.Append(" · elevado ").Append(Dword(token, 20) == 1 ? "sí" : "no");
                texto.Append(" · tipo de elevación ").Append(TipoElevacion(Dword(token, 18)));
                texto.Append(" · UIAccess ").Append(Dword(token, 26));
            }
            finally { CloseHandle(token); }
        }
        else texto.Append(" · token ilegible (error ").Append(Marshal.GetLastWin32Error()).Append(")");
        uint sesion;
        if (ProcessIdToSessionId(pid, out sesion)) texto.Append(" · sesión ").Append(sesion);
        bool enJob;
        if (IsProcessInJob(GetCurrentProcess(), IntPtr.Zero, out enJob)) texto.Append(" · en job ").Append(enJob ? "sí" : "no");
        return texto.ToString();
    }

    static int Dword(IntPtr token, int clase)
    {
        IntPtr valor = Marshal.AllocHGlobal(4);
        try
        {
            int devuelto;
            return GetTokenInformation(token, clase, valor, 4, out devuelto) ? Marshal.ReadInt32(valor) : -1;
        }
        finally { Marshal.FreeHGlobal(valor); }
    }

    static int Integridad(IntPtr token)
    {
        int largo;
        GetTokenInformation(token, 25, IntPtr.Zero, 0, out largo);
        if (largo <= 0) return -1;
        IntPtr datos = Marshal.AllocHGlobal(largo);
        try
        {
            if (!GetTokenInformation(token, 25, datos, largo, out largo)) return -1;
            IntPtr sid = Marshal.ReadIntPtr(datos);
            int cuenta = Marshal.ReadByte(GetSidSubAuthorityCount(sid));
            return Marshal.ReadInt32(GetSidSubAuthority(sid, (uint)(cuenta - 1)));
        }
        finally { Marshal.FreeHGlobal(datos); }
    }

    static string NombreIntegridad(int rid)
    {
        switch (rid)
        {
            case 0x0000: return "No fiable";
            case 0x1000: return "Baja";
            case 0x2000: return "Media";
            case 0x2100: return "Media alta";
            case 0x3000: return "Alta";
            case 0x4000: return "Sistema";
            default: return "desconocida";
        }
    }

    static string TipoElevacion(int tipo)
    {
        switch (tipo)
        {
            case 1: return "Default (sin token dividido)";
            case 2: return "Full (elevado con UAC)";
            case 3: return "Limited (administrador filtrado)";
            default: return "desconocido";
        }
    }

    static string Utc(DateTime utc)
    {
        return utc.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture);
    }

    static string Hora(DateTime utc)
    {
        return utc.ToLocalTime().ToString("HH:mm:ss.fff", CultureInfo.InvariantCulture);
    }

    static string UtcODash(DateTime utc)
    {
        return utc == DateTime.MinValue ? "-" : Utc(utc);
    }

    // Hora del sistema con precisión de microsegundos: DateTime.UtcNow puede
    // avanzar a saltos de 15,6 ms, y la columna utc decide qué pasó antes de revocar.
    static DateTime Ahora()
    {
        long horaArchivo;
        GetSystemTimePreciseAsFileTime(out horaArchivo);
        return DateTime.FromFileTimeUtc(horaArchivo);
    }

    static string Unir(string nota, string mas)
    {
        return nota.Length == 0 ? mas : nota + "; " + mas;
    }

    // Una celda del TSV no lleva caracteres de control: el tabulador y el salto
    // de línea romperían la fila.
    static string Plano(string texto)
    {
        StringBuilder salida = null;
        for (int i = 0; i < texto.Length; i++)
        {
            char c = texto[i];
            if (c < ' ' || c == '\u007F')
            {
                if (salida == null) salida = new StringBuilder(texto, 0, i, texto.Length);
                salida.Append(' ');
            }
            else if (salida != null) salida.Append(c);
        }
        return salida == null ? texto : salida.ToString();
    }

    // Ninguna celda lleva comillas dobles: Import-Csv toma por entrecomillada
    // una celda que empieza por comilla y se traga las filas siguientes sin avisar.
    static string Celda(string texto)
    {
        string plano = Plano(texto);
        return plano.IndexOf('"') < 0 ? plano : plano.Replace("\"", "\\x22");
    }

    static string Recortar(string texto, int maximo)
    {
        if (texto.Length <= maximo) return texto;
        int corte = maximo;
        if (char.IsHighSurrogate(texto[corte - 1])) corte--;  // no partir un par suplente
        return texto.Substring(0, corte) + "…";
    }

    static string Escapar(string texto)
    {
        StringBuilder salida = new StringBuilder(texto.Length + 16);
        foreach (char c in texto)
        {
            if (c == '\\') salida.Append("\\\\");
            else if (c == '\t') salida.Append("\\t");
            else if (c == '\r') salida.Append("\\r");
            else if (c == '\n') salida.Append("\\n");
            else if (c == '"') salida.Append("\\x22");
            else if (c < ' ' || c == '\u007F') salida.Append("\\x").Append(((int)c).ToString("X2"));
            else salida.Append(c);
        }
        return salida.ToString();
    }
}
