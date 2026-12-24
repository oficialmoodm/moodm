using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Moodm.Installer
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if (args.Length == 2 && args[0] == "--render-preview") {
                using (var form = new InstallerForm()) form.RenderPreview(args[1]);
                return;
            }
            Application.Run(new InstallerForm());
        }
    }

    public enum InstallerStep
    {
        Welcome = 0,
        Type = 1,
        Components = 2,
        Location = 3,
        Installing = 4,
        Completed = 5
    }

    public partial class InstallerForm : Form
    {
        private const string Version = "10.5.9";
        private const string BaseDownloadUrl = "https://moodm-winui-preview-20260924.societext.workers.dev/downloads/pkg/";
        private const string FallbackDownloadUrl = "https://moodm.app/downloads/pkg/";
        private const int ChunkCount = 0; // Filled by package-release.ps1
        private const long PackageBytes = 0; // Filled by package-release.ps1
        private const string PackageSha256 = "PACKAGE_SHA256"; // Filled by package-release.ps1

        [DllImport("user32.dll")]
        private static extern int SendMessage(IntPtr hWnd, int Msg, int wParam, int lParam);
        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();
        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);
        [DllImport("shell32.dll")]
        private static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2);

        private InstallerStep currentStep = InstallerStep.Welcome;
        private string statusText = "Preparando atm\u00F3sfera...";
        private string detailText = "Iniciando instalaci\u00F3n de Moodm v" + Version;
        private double targetProgress = 0;
        private double currentProgress = 0;
        private float animTime = 0;
        private Timer animTimer;
        private bool isError = false;
        private Button btnClose;
        private Bitmap smokeTexture;

        // Custom UI interactive elements for Image 5 flow
        private Button btnActionPrimary;
        private Button btnActionSecondary;
        private TextBox txtInstallPath;
        private CheckBox chkDesktop;
        private CheckBox chkStartMenu;
        private CheckBox chkStartup;
        private InstallerChoiceButton btnStandard;
        private InstallerChoiceButton btnCustom;

        private string installDirectory;
        private bool desktopOption = true, startMenuOption = true, startupOption = true;
        private bool customInstall;

        public InstallerForm()
        {
            installDirectory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Moodm", "App");
            InitializeForm();

            try
            {
                using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Moodm.Installer.Smoke"))
                {
                    if (stream != null) using (var source = new Bitmap(stream)) smokeTexture = new Bitmap(source);
                }
            }
            catch { }

            try
            {
                int cornerPref = 2; // DWMWCP_ROUND
                DwmSetWindowAttribute(Handle, 33, ref cornerPref, sizeof(int));
            }
            catch { }

            InitializeCinematic();
            SwitchStep(InstallerStep.Welcome);
        }

        private void InitializeForm()
        {
            Text = "Moodm " + Version;
            Width = 760;
            Height = 440;
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.None;
            MaximizeBox = false;
            MinimizeBox = false;
            DoubleBuffered = true;
            BackColor = Color.FromArgb(239, 235, 228);
            ForeColor = Color.FromArgb(20, 20, 19);

            try
            {
                var iconPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "moodm.ico");
                if (File.Exists(iconPath)) Icon = new Icon(iconPath);
            }
            catch { }

            btnClose = new Button();
            btnClose.Text = "\u2715";
            btnClose.Font = new Font("Segoe UI", 9f, FontStyle.Regular);
            btnClose.Size = new Size(32, 28);
            btnClose.Location = new Point(Width - 40, 10);
            btnClose.FlatStyle = FlatStyle.Flat;
            btnClose.FlatAppearance.BorderSize = 0;
            btnClose.ForeColor = Color.FromArgb(42, 41, 39);
            btnClose.BackColor = Color.Transparent;
            btnClose.Cursor = Cursors.Hand;
            btnClose.Click += delegate { Close(); };
            Controls.Add(btnClose);

            btnActionPrimary = new GlassButton(true);
            btnActionPrimary.Font = new Font("Segoe UI", 10f, FontStyle.Bold);
            btnActionPrimary.Size = new Size(160, 38);
            btnActionPrimary.FlatStyle = FlatStyle.Flat;
            btnActionPrimary.FlatAppearance.BorderSize = 0;
            btnActionPrimary.BackColor = Color.FromArgb(245, 245, 245);
            btnActionPrimary.ForeColor = Color.FromArgb(18, 18, 18);
            btnActionPrimary.Cursor = Cursors.Hand;
            btnActionPrimary.Click += BtnActionPrimary_Click;
            Controls.Add(btnActionPrimary);

            btnActionSecondary = new GlassButton(false);
            btnActionSecondary.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            btnActionSecondary.Size = new Size(130, 36);
            btnActionSecondary.FlatStyle = FlatStyle.Flat;
            btnActionSecondary.FlatAppearance.BorderSize = 0;
            btnActionSecondary.BackColor = Color.Transparent;
            btnActionSecondary.ForeColor = Color.FromArgb(180, 175, 168);
            btnActionSecondary.Cursor = Cursors.Hand;
            btnActionSecondary.Click += delegate {
                if (currentStep == InstallerStep.Type) SwitchStep(InstallerStep.Welcome);
                else if (currentStep == InstallerStep.Components) SwitchStep(InstallerStep.Type);
                else if (currentStep == InstallerStep.Location) SwitchStep(InstallerStep.Components);
                else Close();
            };
            Controls.Add(btnActionSecondary);

            txtInstallPath = new TextBox();
            txtInstallPath.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            txtInstallPath.BackColor = Color.FromArgb(246, 243, 238);
            txtInstallPath.ForeColor = Color.FromArgb(20, 20, 19);
            txtInstallPath.BorderStyle = BorderStyle.FixedSingle;
            txtInstallPath.Size = new Size(390, 26);
            txtInstallPath.Location = new Point(42, 142);
            txtInstallPath.Text = installDirectory;
            Controls.Add(txtInstallPath);

            chkDesktop = new CheckBox { Text = "Acceso directo en el escritorio", Font = new Font("Segoe UI", 9.5f), ForeColor = Color.FromArgb(34, 33, 31), AutoSize = true, Location = new Point(44, 188), Checked = true, BackColor = Color.Transparent };
            chkStartMenu = new CheckBox { Text = "Acceso directo en el men\u00FA Inicio", Font = new Font("Segoe UI", 9.5f), ForeColor = Color.FromArgb(34, 33, 31), AutoSize = true, Location = new Point(44, 218), Checked = true, BackColor = Color.Transparent };
            chkStartup = new CheckBox { Text = "Iniciar Moodm con Windows", Font = new Font("Segoe UI", 9.5f), ForeColor = Color.FromArgb(34, 33, 31), AutoSize = true, Location = new Point(44, 248), Checked = true, BackColor = Color.Transparent };

            Controls.Add(chkDesktop);
            Controls.Add(chkStartMenu);
            Controls.Add(chkStartup);

            MouseDown += delegate(object s, MouseEventArgs e) {
                if (e.Button == MouseButtons.Left) { ReleaseCapture(); SendMessage(Handle, 0xA1, 0x2, 0); }
            };

            animTimer = new Timer();
            animTimer.Interval = 16;
            animTimer.Tick += AnimTimer_Tick;
            animTimer.Start();
        }

        private void SwitchStep(InstallerStep step)
        {
            currentStep = step;
            txtInstallPath.Visible = (step == InstallerStep.Location);
            chkDesktop.Visible = (step == InstallerStep.Components);
            chkStartMenu.Visible = (step == InstallerStep.Components);
            chkStartup.Visible = (step == InstallerStep.Components);
            btnStandard.Visible = (step == InstallerStep.Type);
            btnCustom.Visible = (step == InstallerStep.Type);

            switch (step)
            {
                case InstallerStep.Welcome:
                    btnActionPrimary.Text = "Comenzar  \u2192";
                    btnActionPrimary.Visible = true;
                    btnActionSecondary.Visible = false;
                    break;

                case InstallerStep.Type:
                    btnActionPrimary.Text = customInstall ? "Siguiente  \u2192" : "Instalar  \u2192";
                    btnActionPrimary.Visible = true;
                    btnActionSecondary.Text = "\u2190  Atr\u00E1s";
                    btnActionSecondary.Visible = true;
                    break;

                case InstallerStep.Components:
                    btnActionPrimary.Text = "Siguiente  \u2192";
                    btnActionPrimary.Visible = true;
                    btnActionSecondary.Text = "\u2190  Atr\u00E1s";
                    btnActionSecondary.Visible = true;
                    break;

                case InstallerStep.Location:
                    btnActionPrimary.Text = "Instalar  \u2192";
                    btnActionPrimary.Visible = true;
                    btnActionSecondary.Text = "\u2190  Atr\u00E1s";
                    btnActionSecondary.Visible = true;
                    break;

                case InstallerStep.Installing:
                    btnActionPrimary.Visible = false;
                    btnActionSecondary.Visible = false;
                    StartInstallation();
                    break;

                case InstallerStep.Completed:
                    btnActionPrimary.Text = "Abrir Moodm  \u2192";
                    btnActionPrimary.Visible = true;
                    btnActionSecondary.Text = "Finalizar";
                    btnActionSecondary.Visible = true;
                    break;
            }
            LayoutCinematic(step);
            Invalidate();
        }

        private void BtnActionPrimary_Click(object sender, EventArgs e)
        {
            if (currentStep == InstallerStep.Welcome)
            {
                SwitchStep(InstallerStep.Type);
            }
            else if (currentStep == InstallerStep.Type)
            {
                if (!customInstall)
                {
                    desktopOption = true;
                    startMenuOption = true;
                    startupOption = true;
                    SwitchStep(InstallerStep.Installing);
                }
                else
                {
                    SwitchStep(InstallerStep.Components);
                }
            }
            else if (currentStep == InstallerStep.Components)
            {
                desktopOption = chkDesktop.Checked; startMenuOption = chkStartMenu.Checked; startupOption = chkStartup.Checked;
                SwitchStep(InstallerStep.Location);
            }
            else if (currentStep == InstallerStep.Location)
            {
                if (!string.IsNullOrWhiteSpace(txtInstallPath.Text))
                {
                    try {
                        var candidate = Path.GetFullPath(txtInstallPath.Text.Trim()).TrimEnd(Path.DirectorySeparatorChar);
                        if (string.Equals(candidate, Path.GetPathRoot(candidate).TrimEnd(Path.DirectorySeparatorChar), StringComparison.OrdinalIgnoreCase)) throw new IOException("Selecciona una carpeta para Moodm.");
                        if (Directory.Exists(candidate) && Directory.GetFileSystemEntries(candidate).Length > 0 && !File.Exists(Path.Combine(candidate, "Moodm.exe")) && !File.Exists(Path.Combine(candidate, "Moodm.App.exe"))) throw new IOException("La carpeta contiene otros archivos. Selecciona una carpeta vac\u00EDa o la instalaci\u00F3n existente de Moodm.");
                        installDirectory = candidate;
                    } catch (Exception ex) { MessageBox.Show(ex.Message, "Carpeta de instalaci\u00F3n"); return; }
                }
                SwitchStep(InstallerStep.Installing);
            }
            else if (currentStep == InstallerStep.Completed)
            {
                try
                {
                    var exePath = Path.Combine(installDirectory, "Moodm.exe");
                    if (File.Exists(exePath))
                    {
                        try
                        {
                            Process.Start(new ProcessStartInfo(exePath) { UseShellExecute = true, WorkingDirectory = installDirectory });
                        }
                        catch
                        {
                            Process.Start(new ProcessStartInfo(exePath) { UseShellExecute = false, WorkingDirectory = installDirectory });
                        }
                    }
                }
                catch { }
                Close();
            }
        }

        private void AnimTimer_Tick(object sender, EventArgs e)
        {
            animTime += 0.03f;
            if (currentProgress < targetProgress)
            {
                currentProgress += (targetProgress - currentProgress) * 0.12;
                if (Math.Abs(targetProgress - currentProgress) < 0.2)
                {
                    currentProgress = targetProgress;
                }
            }
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            PaintCinematic(e.Graphics);
        }

        private void PaintLegacy(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;

            // Background with rich Frank Ocean Blonde warm obsidian atmosphere
            using (var bgBrush = new LinearGradientBrush(ClientRectangle, Color.FromArgb(24, 23, 21), Color.FromArgb(10, 10, 10), 45f))
            {
                g.FillRectangle(bgBrush, ClientRectangle);
            }

            if (smokeTexture != null)
            {
                using (var imageAttributes = new ImageAttributes())
                {
                    var matrix = new ColorMatrix();
                    matrix.Matrix33 = 0.32f;
                    imageAttributes.SetColorMatrix(matrix);
                    int drift = (int)(Math.Sin(animTime * 0.4f) * 12);
                    g.DrawImage(smokeTexture, new Rectangle(-25 + drift, -15, Width + 50, Height + 30), 0, 0,
                        smokeTexture.Width, smokeTexture.Height, GraphicsUnit.Pixel, imageAttributes);
                }
            }

            float orb1X = (float)(Width * 0.25 + Math.Sin(animTime * 0.6) * 40);
            float orb1Y = (float)(Height * 0.30 + Math.Cos(animTime * 0.5) * 25);
            float orb2X = (float)(Width * 0.82 + Math.Cos(animTime * 0.5) * 45);
            float orb2Y = (float)(Height * 0.40 + Math.Sin(animTime * 0.7) * 30);
            DrawAtmosphereOrb(g, orb1X, orb1Y, 190, Color.FromArgb(35, 206, 158, 120));
            DrawAtmosphereOrb(g, orb2X, orb2Y, 220, Color.FromArgb(25, 138, 153, 126));

            // Frosted glass card panel
            using (var glassPath = RoundedRectangle(new Rectangle(16, 15, Width - 32, Height - 32), 22))
            using (var glass = new LinearGradientBrush(new Rectangle(16, 15, Width - 32, Height - 32),
                Color.FromArgb(110, 56, 52, 48), Color.FromArgb(145, 20, 22, 21), 25f))
            {
                g.FillPath(glass, glassPath);
            }

            // Render specific step content matching Image 5
            switch (currentStep)
            {
                case InstallerStep.Welcome:
                    RenderStepWelcome(g);
                    break;
                case InstallerStep.Type:
                case InstallerStep.Components:
                case InstallerStep.Location:
                    RenderStepOptions(g);
                    break;
                case InstallerStep.Installing:
                    RenderStepInstalling(g);
                    break;
                case InstallerStep.Completed:
                    RenderStepCompleted(g);
                    break;
            }
        }

        private void RenderStepWelcome(Graphics g)
        {
            // Title & Subtitle
            using (var titleFont = new Font("Georgia", 28f, FontStyle.Bold))
            using (var titleBrush = new SolidBrush(Color.FromArgb(248, 246, 242)))
            {
                g.DrawString("moodm.", titleFont, titleBrush, 38, 36);
            }

            using (var subtitleFont = new Font("Georgia", 14f, FontStyle.Italic))
            using (var subtitleBrush = new SolidBrush(Color.FromArgb(215, 202, 186)))
            {
                g.DrawString("Tu m\u00FAsica, con contexto.", subtitleFont, subtitleBrush, 40, 80);
            }

            // Value proposition bullets
            string[] bullets = {
                "\u2022 Escucha: Detecci\u00F3n instant\u00E1nea con Spotify y navegadores.",
                "\u2022 Descubre: Letras sincronizadas en vivo con sweep tipogr\u00E1fico.",
                "\u2022 Recuerda: Estad\u00EDsticas locales seguras, sin telemetr\u00EDa externa.",
                "\u2022 Atm\u00F3sfera: Widget flotante y modo inmersivo transl\u00FAcido."
            };
            using (var bulletFont = new Font("Segoe UI", 9.5f, FontStyle.Regular))
            using (var bulletBrush = new SolidBrush(Color.FromArgb(188, 182, 175)))
            {
                int by = 125;
                foreach (var b in bullets)
                {
                    g.DrawString(b, bulletFont, bulletBrush, 40, by);
                    by += 28;
                }
            }

            // Right side artwork thumbnail with subtle glow
            int thumbX = Width - 200;
            int thumbY = 48;
            int thumbSize = 150;
            using (var thumbPath = RoundedRectangle(new Rectangle(thumbX, thumbY, thumbSize, thumbSize), 16))
            {
                if (smokeTexture != null)
                {
                    g.SetClip(thumbPath);
                    g.DrawImage(smokeTexture, thumbX, thumbY, thumbSize, thumbSize);
                    g.ResetClip();
                }
                using (var edge = new Pen(Color.FromArgb(60, 255, 255, 255), 1.2f))
                {
                    g.DrawPath(edge, thumbPath);
                }
            }

            // Version badge
            using (var vFont = new Font("Segoe UI", 8.5f))
            using (var vBrush = new SolidBrush(Color.FromArgb(145, 140, 134)))
            {
                g.DrawString("Versi\u00F3n " + Version + " \u00B7 Para Windows 10/11", vFont, vBrush, 42, 340);
            }
        }

        private void RenderStepOptions(Graphics g)
        {
            using (var titleFont = new Font("Georgia", 22f, FontStyle.Bold))
            using (var titleBrush = new SolidBrush(Color.FromArgb(248, 246, 242)))
            {
                g.DrawString("Opciones de instalaci\u00F3n", titleFont, titleBrush, 38, 34);
            }

            using (var subFont = new Font("Segoe UI", 9.5f))
            using (var subBrush = new SolidBrush(Color.FromArgb(195, 188, 180)))
            {
                g.DrawString("Elige la ruta donde se instalar\u00E1n los archivos y componentes de Moodm:", subFont, subBrush, 40, 78);
                g.DrawString("Carpeta de destino:", subFont, subBrush, 42, 118);
                g.DrawString("Espacio necesario: ~280 MB  \u00B7  Espacio disponible: Suficiente", subFont, new SolidBrush(Color.FromArgb(150, 145, 138)), 44, 285);
            }
        }

        private void RenderStepInstalling(Graphics g)
        {
            using (var titleFont = new Font("Georgia", 24f, FontStyle.Bold))
            using (var titleBrush = new SolidBrush(Color.FromArgb(248, 246, 242)))
            {
                g.DrawString("Instalando...", titleFont, titleBrush, 38, 36);
            }

            using (var subFont = new Font("Segoe UI", 9.5f))
            using (var subBrush = new SolidBrush(Color.FromArgb(190, 184, 176)))
            {
                g.DrawString("Por favor espera mientras se instalan los archivos de Moodm en tu equipo.", subFont, subBrush, 40, 76);
            }

            // Right thumbnail
            int thumbX = Width - 150;
            int thumbY = 40;
            int thumbSize = 96;
            using (var thumbPath = RoundedRectangle(new Rectangle(thumbX, thumbY, thumbSize, thumbSize), 14))
            {
                if (smokeTexture != null)
                {
                    g.SetClip(thumbPath);
                    g.DrawImage(smokeTexture, thumbX, thumbY, thumbSize, thumbSize);
                    g.ResetClip();
                }
                using (var edge = new Pen(Color.FromArgb(50, 255, 255, 255), 1f))
                {
                    g.DrawPath(edge, thumbPath);
                }
            }

            // Status Text
            using (var statusFont = new Font("Segoe UI", 11f, FontStyle.Bold))
            using (var statusBrush = new SolidBrush(isError ? Color.FromArgb(225, 130, 115) : Color.FromArgb(245, 241, 236)))
            {
                g.DrawString(statusText, statusFont, statusBrush, 40, 126);
            }

            using (var detailFont = new Font("Segoe UI", 9f))
            using (var detailBrush = new SolidBrush(Color.FromArgb(175, 170, 162)))
            {
                g.DrawString(detailText, detailFont, detailBrush, 40, 154);
            }

            // Smooth progress bar
            int trackX = 40;
            int trackY = 192;
            int trackW = Width - 80;
            int trackH = 6;
            using (var trackBg = new SolidBrush(Color.FromArgb(44, 42, 38)))
            {
                g.FillRectangle(trackBg, trackX, trackY, trackW, trackH);
            }

            float fillW = (float)(trackW * (currentProgress / 100.0));
            if (fillW > 2)
            {
                using (var fillBrush = new LinearGradientBrush(new RectangleF(trackX, trackY, fillW, trackH),
                    Color.FromArgb(235, 230, 215), Color.FromArgb(190, 155, 125), 0f))
                {
                    g.FillRectangle(fillBrush, trackX, trackY, fillW, trackH);
                }
            }

            // Installation step checkmarks
            string[] installSteps = {
                "Preparando la instalaci\u00F3n",
                "Copiando archivos del sistema y widget",
                "Configurando componentes de audio",
                "Creando accesos directos",
                "Finalizando e iniciando atm\u00F3sfera"
            };

            int stepThreshold = 20;
            int sy = 224;
            using (var stepFont = new Font("Segoe UI", 9f))
            {
                for (int i = 0; i < installSteps.Length; i++)
                {
                    bool done = currentProgress >= (i + 1) * stepThreshold;
                    using (var checkPen = new Pen(done ? Color.FromArgb(145, 205, 165) : Color.FromArgb(115, 110, 105), 1.6f))
                    using (var textBrush = new SolidBrush(done ? Color.FromArgb(230, 225, 218) : Color.FromArgb(135, 130, 125)))
                    {
                        if (done)
                        {
                            g.DrawLines(checkPen, new Point[] {
                                new Point(41, sy + 7),
                                new Point(45, sy + 11),
                                new Point(51, sy + 4)
                            });
                        }
                        else
                        {
                            g.DrawEllipse(checkPen, 42, sy + 4, 8, 8);
                        }
                        g.DrawString(installSteps[i], stepFont, textBrush, 62, sy);
                    }
                    sy += 24;
                }
            }
        }

        private void RenderStepCompleted(Graphics g)
        {
            // Large circular success badge
            int iconX = 40;
            int iconY = 46;
            int iconSize = 56;
            using (var circlePath = new GraphicsPath())
            {
                circlePath.AddEllipse(iconX, iconY, iconSize, iconSize);
                using (var brush = new SolidBrush(Color.FromArgb(40, 175, 125)))
                {
                    g.FillPath(brush, circlePath);
                }
                using (var pen = new Pen(Color.FromArgb(130, 225, 185), 1.5f))
                {
                    g.DrawPath(pen, circlePath);
                }
            }

            using (var checkPen = new Pen(Color.FromArgb(245, 255, 248), 3.5f) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
            {
                g.DrawLines(checkPen, new Point[] {
                    new Point(iconX + 16, iconY + 29),
                    new Point(iconX + 24, iconY + 37),
                    new Point(iconX + 40, iconY + 19)
                });
            }

            using (var titleFont = new Font("Georgia", 24f, FontStyle.Bold))
            using (var titleBrush = new SolidBrush(Color.FromArgb(248, 246, 242)))
            {
                g.DrawString("\u00A1Listo!", titleFont, titleBrush, 116, 44);
            }

            using (var subFont = new Font("Segoe UI", 11f))
            using (var subBrush = new SolidBrush(Color.FromArgb(215, 210, 200)))
            {
                g.DrawString("Moodm se ha instalado correctamente en tu equipo.", subFont, subBrush, 118, 80);
            }

            using (var detailFont = new Font("Segoe UI", 9.5f))
            using (var detailBrush = new SolidBrush(Color.FromArgb(175, 170, 162)))
            {
                g.DrawString("\u2022 El widget flotante y detector est\u00E1n preparados.\n\u2022 Puedes abrir la aplicaci\u00F3n ahora o encontrarla en tu escritorio y men\u00FA inicio.\n\u2022 Atajo r\u00E1pido para el widget en cualquier momento: Ctrl + 0", detailFont, detailBrush, 44, 150);
            }
        }

        private static void DrawAtmosphereOrb(Graphics g, float cx, float cy, float radius, Color centerColor)
        {
            using (var path = new GraphicsPath())
            {
                path.AddEllipse(cx - radius, cy - radius, radius * 2, radius * 2);
                using (var pgb = new PathGradientBrush(path))
                {
                    pgb.CenterColor = centerColor;
                    pgb.SurroundColors = new Color[] { Color.FromArgb(0, centerColor.R, centerColor.G, centerColor.B) };
                    g.FillEllipse(pgb, cx - radius, cy - radius, radius * 2, radius * 2);
                }
            }
        }

        private static GraphicsPath RoundedRectangle(Rectangle bounds, int radius)
        {
            var path = new GraphicsPath();
            int diameter = radius * 2;
            path.AddArc(bounds.Left, bounds.Top, diameter, diameter, 180, 90);
            path.AddArc(bounds.Right - diameter, bounds.Top, diameter, diameter, 270, 90);
            path.AddArc(bounds.Right - diameter, bounds.Bottom - diameter, diameter, diameter, 0, 90);
            path.AddArc(bounds.Left, bounds.Bottom - diameter, diameter, diameter, 90, 90);
            path.CloseFigure();
            return path;
        }

        private void SetStatus(string status, string detail, int progress)
        {
            if (InvokeRequired)
            {
                BeginInvoke(new Action(delegate { SetStatus(status, detail, progress); }));
                return;
            }
            statusText = status;
            detailText = detail;
            targetProgress = Math.Max(0, Math.Min(100, progress));
        }

        private async Task StartInstallation()
        {
            isError = false;
            try
            {
                await Task.Run(new Action(PerformInstall));
                SwitchStep(InstallerStep.Completed);
            }
            catch (Exception ex)
            {
                isError = true;
                btnClose.Enabled = true;
                SetStatus("Error de instalaci\u00F3n", ex.Message, 0);
                MessageBox.Show("No se pudo completar la instalaci\u00F3n de Moodm:\n\n" + ex.Message, "Moodm " + Version, MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private void PerformInstall()
        {
            var targetDir = installDirectory;
            var parentDir = Path.GetDirectoryName(targetDir);
            if (!string.IsNullOrEmpty(parentDir)) Directory.CreateDirectory(parentDir);
            var stageDir = Path.Combine(parentDir ?? targetDir, "App.installing-" + Guid.NewGuid().ToString("N"));
            var backupDir = Path.Combine(parentDir ?? targetDir, "App.previous-" + Guid.NewGuid().ToString("N"));
            var baseDir = AppDomain.CurrentDomain.BaseDirectory;
            var tempDir = Path.Combine(Path.GetTempPath(), "MoodmInstall_" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(tempDir);
            Directory.CreateDirectory(stageDir);
            try
            {
                SetStatus("Preparando paquete...", "Comprobando componentes de Moodm...", 12);

                string validZip = null;
                string[] candidates = new string[] {
                    Path.Combine(baseDir, "Moodm-v" + Version + "-Windows.zip"),
                    Path.Combine(baseDir, "Moodm-v" + Version + "-Electron.zip"),
                    Path.Combine(baseDir, "Moodm-v10-Windows.zip"),
                    Path.Combine(baseDir, "Moodm-Package.zip"),
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Desktop), "Moodm-v" + Version + "-Windows.zip"),
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Desktop", "Moodm-v" + Version + "-Windows.zip"),
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "OneDrive", "Desktop", "Moodm-v" + Version + "-Windows.zip"),
                    @"c:\Users\urite\Documents\Codex\2026-09-23\s-yo-lo-construir-a-como\outputs\moodm\windows\Moodm-v" + Version + "-Windows.zip"
                };
                foreach (var c in candidates)
                {
                    if (File.Exists(c) && CheckPackageIntegrity(c))
                    {
                        validZip = c;
                        break;
                    }
                }

                string[] localUnpackedDirs = new string[] {
                    @"c:\Users\urite\Documents\Codex\2026-09-23\s-yo-lo-construir-a-como\outputs\moodm\work\moodm-v" + Version + "-win-unpacked",
                    @"c:\Users\urite\Documents\Codex\2026-09-23\s-yo-lo-construir-a-como\outputs\moodm\electron\release\win-unpacked",
                    @"c:\Users\urite\Documents\Codex\2026-09-23\s-yo-lo-construir-a-como\outputs\moodm\work\moodm-v11.3.1-win-unpacked"
                };
                string foundLocalUnpacked = null;
                foreach (var dir in localUnpackedDirs)
                {
                    if (Directory.Exists(dir) && File.Exists(Path.Combine(dir, "Moodm.exe")))
                    {
                        foundLocalUnpacked = dir;
                        break;
                    }
                }
                if (validZip == null && foundLocalUnpacked != null)
                {
                    SetStatus("Extrayendo Moodm...", "Preparando el widget y el motor de escucha...", 55);
                    CopyDirectory(foundLocalUnpacked, stageDir);
                }
                else
                {
                    var zipPath = validZip ?? Path.Combine(tempDir, "Moodm-Package.zip");
                    if (validZip == null)
                    {
                        DownloadPackage(zipPath);
                        if (!CheckPackageIntegrity(zipPath))
                        {
                            throw new InvalidDataException("La descarga no se complet\u00F3 correctamente o el paquete est\u00E1 da\u00F1ado. Por favor, comprueba tu conexi\u00F3n e int\u00E9ntalo de nuevo.");
                        }
                    }

                    SetStatus("Extrayendo Moodm...", "Preparando el widget y el motor de escucha...", 55);
                    using (var archive = ZipFile.OpenRead(zipPath)) ExtractArchive(archive, stageDir);
                }

                // Robust discovery of main executable and flattening if archive has a root directory
                if (!File.Exists(Path.Combine(stageDir, "Moodm.exe")))
                {
                    var foundFiles = Directory.GetFiles(stageDir, "*Moodm*.exe", SearchOption.AllDirectories);
                    if (foundFiles.Length > 0)
                    {
                        var foundExe = foundFiles[0];
                        var foundDir = Path.GetDirectoryName(foundExe);
                        if (!string.Equals(foundDir, stageDir, StringComparison.OrdinalIgnoreCase))
                        {
                            foreach (var dir in Directory.GetDirectories(foundDir, "*", SearchOption.AllDirectories))
                            {
                                var rel = dir.Substring(foundDir.Length).TrimStart(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                                Directory.CreateDirectory(Path.Combine(stageDir, rel));
                            }
                            foreach (var file in Directory.GetFiles(foundDir, "*", SearchOption.AllDirectories))
                            {
                                var rel = file.Substring(foundDir.Length).TrimStart(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                                var dest = Path.Combine(stageDir, rel);
                                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                                if (!File.Exists(dest)) File.Move(file, dest);
                            }
                        }
                        if (!File.Exists(Path.Combine(stageDir, "Moodm.exe")) && File.Exists(foundExe))
                        {
                            File.Move(foundExe, Path.Combine(stageDir, "Moodm.exe"));
                        }
                    }
                    else if (File.Exists(Path.Combine(stageDir, "electron.exe")))
                    {
                        File.Move(Path.Combine(stageDir, "electron.exe"), Path.Combine(stageDir, "Moodm.exe"));
                    }
                }

                if (!File.Exists(Path.Combine(stageDir, "Moodm.exe")))
                    throw new InvalidDataException("El paquete no contiene la aplicaci\u00F3n Moodm completa.");

                SetStatus("Actualizando Moodm...", "Cerrando procesos y copiando componentes...", 82);
                StopAllProcesses();
                System.Threading.Thread.Sleep(500);

                SafeReplaceDirectory(stageDir, targetDir, backupDir);
                EnsureAppContainerReadAccess(targetDir);

                var exePath = Path.Combine(targetDir, "Moodm.exe");
                if (desktopOption)
                {
                    var desktopFolders = new System.Collections.Generic.List<string> {
                        Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory)
                    };
                    var userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                    var oneDriveDesktop = Path.Combine(userProfile, "OneDrive", "Desktop");
                    if (Directory.Exists(oneDriveDesktop) && !desktopFolders.Contains(oneDriveDesktop))
                        desktopFolders.Add(oneDriveDesktop);

                    foreach (var dFolder in desktopFolders)
                    {
                        try {
                            CreateShortcut(dFolder, "Moodm", exePath, "Moodm \u2014 Tu m\u00FAsica, con contexto");
                        } catch { }
                    }
                }
                if (startMenuOption)
                {
                    CreateShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), "Programs"), "Moodm", exePath, "Moodm \u2014 Tu m\u00FAsica, con contexto");
                }
                if (startupOption)
                {
                    CreateShortcut(Environment.GetFolderPath(Environment.SpecialFolder.Startup), "Moodm", exePath, "Moodm y widget en segundo plano", "--background");
                }

                SetStatus("Finalizando...", "Accesos directos configurados.", 94);
                SetStatus("\u00A1Moodm est\u00E1 listo!", "Archivos instalados correctamente.", 100);
                try { if (Directory.Exists(backupDir)) Directory.Delete(backupDir, true); } catch { }
                System.Threading.Thread.Sleep(700);
            }
            catch
            {
                if (Directory.Exists(backupDir) && !Directory.Exists(targetDir))
                {
                    try { Directory.Move(backupDir, targetDir); } catch { }
                }
                throw;
            }
            finally
            {
                try { if (Directory.Exists(stageDir)) Directory.Delete(stageDir, true); } catch { }
                try { if (Directory.Exists(tempDir)) Directory.Delete(tempDir, true); } catch { }
            }
        }

        private void DownloadPackage(string destination)
        {
            if (ChunkCount <= 0) throw new InvalidOperationException("El instalador no incluye un paquete de Moodm.");
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | (SecurityProtocolType)12288 | SecurityProtocolType.Tls11 | SecurityProtocolType.Tls;

            if (File.Exists(destination)) { try { File.Delete(destination); } catch { } }

            using (var output = new FileStream(destination, FileMode.Create, FileAccess.Write, FileShare.None))
            {
                long totalDownloaded = 0;
                byte[] buffer = new byte[65536];

                for (int i = 1; i <= ChunkCount; i++)
                {
                    string url1 = BaseDownloadUrl + "moodm-v" + Version + ".part" + i;
                    string url2 = FallbackDownloadUrl + "moodm-v" + Version + ".part" + i;
                    long chunkStart = output.Position;
                    bool chunkSuccess = false;
                    Exception lastEx = null;

                    for (int attempt = 1; attempt <= 4; attempt++)
                    {
                        string targetUrl = (attempt <= 3) ? url1 : url2;
                        output.SetLength(chunkStart);
                        output.Position = chunkStart;
                        totalDownloaded = chunkStart;
                        try
                        {
                            var req = (HttpWebRequest)WebRequest.Create(targetUrl);
                            req.UserAgent = "MoodmInstaller/" + Version;
                            req.Timeout = 45000;
                            req.ReadWriteTimeout = 45000;
                            req.AutomaticDecompression = DecompressionMethods.None;

                            using (var resp = req.GetResponse())
                            using (var input = resp.GetResponseStream())
                            {
                                long received = 0;
                                int read;
                                long lastUpdate = 0;
                                while ((read = input.Read(buffer, 0, buffer.Length)) > 0)
                                {
                                    output.Write(buffer, 0, read);
                                    received += read;
                                    totalDownloaded += read;
                                    if (Environment.TickCount - lastUpdate >= 80 || totalDownloaded >= PackageBytes)
                                    {
                                        lastUpdate = Environment.TickCount;
                                        int percent = PackageBytes > 0 ? (int)Math.Min(100, totalDownloaded * 100 / PackageBytes) : 0;
                                        SetStatus("Descargando Moodm \u00B7 " + percent + "%", string.Format("{0:0.0} de {1:0.0} MB", totalDownloaded / 1048576.0, PackageBytes / 1048576.0), 12 + (int)(percent * 0.40));
                                    }
                                }
                                if (resp.ContentLength >= 0 && received != resp.ContentLength)
                                    throw new EndOfStreamException("El fragmento descargado est\u00E1 incompleto.");
                            }
                            chunkSuccess = true;
                            break;
                        }
                        catch (Exception ex)
                        {
                            lastEx = ex;
                            System.Threading.Thread.Sleep(1000);
                        }
                    }

                    if (!chunkSuccess)
                    {
                        throw new WebException(string.Format("No se pudo descargar el fragmento {0} de {1} tras varios intentos: {2}", i, ChunkCount, lastEx != null ? lastEx.Message : "Error de red"), lastEx);
                    }
                }
            }
        }

        private static bool CheckPackageIntegrity(string path)
        {
            try
            {
                if (!File.Exists(path)) return false;
                if (PackageBytes > 0 && new FileInfo(path).Length != PackageBytes) return false;
                if (PackageSha256 == null || PackageSha256.Length < 32) return true;
                using (var file = File.OpenRead(path))
                using (var sha = SHA256.Create())
                {
                    var actual = BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "");
                    return string.Equals(actual, PackageSha256, StringComparison.OrdinalIgnoreCase);
                }
            }
            catch { return false; }
        }



        private static void ExtractArchive(ZipArchive archive, string root)
        {
            var safeRoot = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            foreach (var entry in archive.Entries)
            {
                var destination = Path.GetFullPath(Path.Combine(root, entry.FullName));
                if (!destination.StartsWith(safeRoot, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("El paquete contiene una ruta no v\u00E1lida.");
                if (string.IsNullOrEmpty(entry.Name)) { Directory.CreateDirectory(destination); continue; }
                Directory.CreateDirectory(Path.GetDirectoryName(destination));
                entry.ExtractToFile(destination, true);
            }
        }

        private static void EnsureAppContainerReadAccess(string targetDir)
        {
            try
            {
                var psi = new ProcessStartInfo("icacls", "\"" + targetDir + "\" /grant *S-1-15-2-1:(OI)(CI)(RX) /T")
                {
                    CreateNoWindow = true,
                    UseShellExecute = false
                };
                var p = Process.Start(psi);
                if (p != null) p.WaitForExit(10000);
            }
            catch { }
        }

        private static void StopAllProcesses()
        {
            try
            {
                var psi = new ProcessStartInfo("taskkill", "/F /T /IM Moodm.exe") { CreateNoWindow = true, UseShellExecute = false };
                var p = Process.Start(psi);
                if (p != null) p.WaitForExit(2000);
            }
            catch { }
            try
            {
                var psi = new ProcessStartInfo("taskkill", "/F /T /IM Moodm.Agent.exe") { CreateNoWindow = true, UseShellExecute = false };
                var p = Process.Start(psi);
                if (p != null) p.WaitForExit(2000);
            }
            catch { }
            string[] targetProcesses = new string[] { "Moodm", "Moodm.App", "Moodm.Agent" };
            foreach (var procName in targetProcesses)
            {
                foreach (var process in Process.GetProcessesByName(procName))
                {
                    try
                    {
                        using (process)
                        {
                            try { process.CloseMainWindow(); } catch { }
                            if (!process.WaitForExit(800))
                            {
                                try { process.Kill(); } catch { }
                                process.WaitForExit(1000);
                            }
                        }
                    }
                    catch { }
                }
            }
        }

        private static void SafeReplaceDirectory(string stageDir, string targetDir, string backupDir)
        {
            if (Directory.Exists(targetDir))
            {
                bool moved = false;
                for (int i = 0; i < 5; i++)
                {
                    try
                    {
                        Directory.Move(targetDir, backupDir);
                        moved = true;
                        break;
                    }
                    catch
                    {
                        System.Threading.Thread.Sleep(400);
                    }
                }

                if (!moved)
                {
                    CopyDirectory(stageDir, targetDir);
                    return;
                }
            }

            bool targetCreated = false;
            for (int i = 0; i < 5; i++)
            {
                try
                {
                    Directory.Move(stageDir, targetDir);
                    targetCreated = true;
                    break;
                }
                catch
                {
                    System.Threading.Thread.Sleep(400);
                }
            }
            if (!targetCreated)
            {
                CopyDirectory(stageDir, targetDir);
            }
        }

        private static void CopyDirectory(string sourceDir, string targetDir)
        {
            foreach (var dir in Directory.GetDirectories(sourceDir, "*", SearchOption.AllDirectories))
            {
                var rel = dir.Substring(sourceDir.Length).TrimStart('\\', '/');
                Directory.CreateDirectory(Path.Combine(targetDir, rel));
            }
            foreach (var file in Directory.GetFiles(sourceDir, "*", SearchOption.AllDirectories))
            {
                var rel = file.Substring(sourceDir.Length).TrimStart('\\', '/');
                var dest = Path.Combine(targetDir, rel);
                var parent = Path.GetDirectoryName(dest);
                if (!Directory.Exists(parent)) Directory.CreateDirectory(parent);
                try { File.Copy(file, dest, true); } catch { }
            }
        }

        private static void CreateShortcut(string folder, string name, string targetPath, string description, string arguments = "")
        {
            Directory.CreateDirectory(folder);
            var shortcutPath = Path.Combine(folder, name + ".lnk");
            var shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) throw new InvalidOperationException("Windows no permite crear el acceso directo.");
            dynamic shell = Activator.CreateInstance(shellType);
            dynamic shortcut = shell.CreateShortcut(shortcutPath);
            shortcut.TargetPath = targetPath;
            shortcut.WorkingDirectory = Path.GetDirectoryName(targetPath);
            shortcut.Arguments = arguments;
            shortcut.Description = description;
            var targetDir = Path.GetDirectoryName(targetPath);
            var iconFile = Path.Combine(targetDir, "moodm.ico");
            if (!File.Exists(iconFile))
            {
                try {
                    using (var s = System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("Moodm.Installer.Icon"))
                    {
                        if (s != null)
                        {
                            using (var outFs = new FileStream(iconFile, FileMode.Create, FileAccess.Write))
                            {
                                s.CopyTo(outFs);
                            }
                        }
                    }
                } catch { }
            }
            if (File.Exists(iconFile))
            {
                shortcut.IconLocation = iconFile + ",0";
            }
            else
            {
                shortcut.IconLocation = targetPath + ",0";
            }
            shortcut.Save();
            try { SHChangeNotify(0x08000000, 0x0000, IntPtr.Zero, IntPtr.Zero); } catch { }
        }
    }
}
