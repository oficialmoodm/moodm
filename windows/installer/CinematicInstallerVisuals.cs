using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

namespace Moodm.Installer
{
    public partial class InstallerForm
    {
        private Bitmap albumArt;
        private Button browse;

        public void RenderPreview(string directory)
        {
            Directory.CreateDirectory(directory);
            animTimer.Stop();
            Show();
            foreach (InstallerStep step in Enum.GetValues(typeof(InstallerStep)))
            {
                currentStep = step;
                txtInstallPath.Visible = step == InstallerStep.Location;
                chkDesktop.Visible = chkStartMenu.Visible = chkStartup.Visible = step == InstallerStep.Components;
                btnStandard.Visible = btnCustom.Visible = step == InstallerStep.Type;
                btnActionPrimary.Visible = step != InstallerStep.Installing;
                btnActionSecondary.Visible = step == InstallerStep.Type || step == InstallerStep.Components || step == InstallerStep.Location || step == InstallerStep.Completed;
                currentProgress = targetProgress = step == InstallerStep.Completed ? 100 : 67;
                statusText = "Extrayendo archivos…";
                ConfigurePreviewActions(step);
                LayoutCinematic(step);
                using (var bitmap = new Bitmap(Width, Height))
                {
                    DrawToBitmap(bitmap, ClientRectangle);
                    bitmap.Save(Path.Combine(directory, step + ".png"), ImageFormat.Png);
                }
            }
        }

        private void ConfigurePreviewActions(InstallerStep step)
        {
            btnActionPrimary.Size = new Size(145, 39);
            if (step == InstallerStep.Welcome) btnActionPrimary.Text = "Comenzar  →";
            else if (step == InstallerStep.Type || step == InstallerStep.Components) btnActionPrimary.Text = "Siguiente  →";
            else if (step == InstallerStep.Location) btnActionPrimary.Text = "Instalar  →";
            else if (step == InstallerStep.Completed) btnActionPrimary.Text = "Abrir Moodm  →";
            btnActionSecondary.Text = step == InstallerStep.Completed ? "Finalizar" : "←  Atrás";
        }

        private void InitializeCinematic()
        {
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Moodm.Installer.Artwork"))
                if (stream != null) using (var source = new Bitmap(stream)) albumArt = new Bitmap(source);

            btnActionPrimary.Size = new Size(145, 39);
            btnActionPrimary.Font = new Font("Segoe UI", 10f, FontStyle.Regular);
            btnActionSecondary.Size = new Size(112, 37);

            chkDesktop.Text = "";
            chkDesktop.AccessibleName = "Acceso directo en el escritorio";
            chkStartMenu.Text = "";
            chkStartMenu.AccessibleName = "Acceso directo en el menú Inicio";
            chkStartup.Text = "";
            chkStartup.AccessibleName = "Iniciar Moodm con Windows";

            btnStandard = new InstallerChoiceButton {
                Title = "Instalación estándar",
                Subtitle = "Recomendada para la mayoría\nde usuarios.",
                Selected = true,
                Size = new Size(292, 145)
            };
            btnCustom = new InstallerChoiceButton {
                Title = "Instalación personalizada",
                Subtitle = "Selecciona ubicación, componentes\ny opciones avanzadas.",
                Selected = false,
                Size = new Size(292, 145)
            };
            btnStandard.Click += delegate {
                customInstall = false; btnStandard.Selected = true; btnCustom.Selected = false;
                chkDesktop.Checked = chkStartMenu.Checked = chkStartup.Checked = true;
                desktopOption = startMenuOption = startupOption = true;
                if (currentStep == InstallerStep.Type) btnActionPrimary.Text = "Instalar  →";
            };
            btnCustom.Click += delegate {
                customInstall = true; btnStandard.Selected = false; btnCustom.Selected = true;
                if (currentStep == InstallerStep.Type) btnActionPrimary.Text = "Siguiente  →";
            };
            Controls.Add(btnStandard);
            Controls.Add(btnCustom);

            browse = new GlassButton(false) { Text = "Abrir", Size = new Size(72, 34), Font = new Font("Segoe UI", 9f) };
            browse.Click += delegate {
                using (var dialog = new FolderBrowserDialog { Description = "Elige una carpeta para Moodm", SelectedPath = installDirectory })
                    if (dialog.ShowDialog(this) == DialogResult.OK) txtInstallPath.Text = Path.Combine(dialog.SelectedPath, "Moodm");
            };
            Controls.Add(browse);
            FormClosing += delegate(object sender, FormClosingEventArgs e) {
                if (currentStep == InstallerStep.Installing && !isError) e.Cancel = true;
            };
            FormClosed += delegate {
                animTimer.Stop(); animTimer.Dispose();
                if (albumArt != null) albumArt.Dispose();
                if (smokeTexture != null) smokeTexture.Dispose();
            };
            try { int noBorder = unchecked((int)0xFFFFFFFE); DwmSetWindowAttribute(Handle, 34, ref noBorder, sizeof(int)); } catch { }
        }

        private void LayoutCinematic(InstallerStep step)
        {
            btnClose.Enabled = step != InstallerStep.Installing || isError;
            btnClose.Location = new Point(Width - 42, 9);
            btnStandard.Location = new Point(66, 145);
            btnCustom.Location = new Point(390, 145);
            browse.Visible = step == InstallerStep.Location;

            txtInstallPath.BorderStyle = BorderStyle.FixedSingle;
            txtInstallPath.Location = new Point(58, 183);
            txtInstallPath.Size = new Size(430, 27);
            browse.Location = new Point(500, 178);
            chkDesktop.Location = new Point(66, 158);
            chkStartMenu.Location = new Point(66, 205);
            chkStartup.Location = new Point(66, 252);

            btnActionPrimary.Location = new Point(Width - 177, Height - 57);
            btnActionSecondary.Location = new Point(34, Height - 56);
            btnActionSecondary.Size = new Size(112, 37);
            if (step == InstallerStep.Welcome) btnActionPrimary.Location = new Point(64, 292);
            if (step == InstallerStep.Completed)
            {
                btnActionPrimary.Location = new Point(60, 294);
                btnActionPrimary.Size = new Size(151, 39);
                btnActionSecondary.Location = new Point(228, 295);
                btnActionSecondary.Size = new Size(104, 37);
            }
        }

        internal void PaintCinematic(Graphics g)
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
            g.Clear(Color.FromArgb(239, 235, 228));
            using (var wash = new LinearGradientBrush(ClientRectangle, Color.FromArgb(244, 241, 235), Color.FromArgb(227, 222, 214), 22f)) g.FillRectangle(wash, ClientRectangle);
            DrawPaperGrain(g);
            DrawLabel(g, "moodm", 13, 45, 22, true, Color.FromArgb(12, 12, 12));
            DrawWindowMarks(g);

            switch (currentStep)
            {
                case InstallerStep.Welcome: DrawWelcome(g); break;
                case InstallerStep.Type: DrawType(g); break;
                case InstallerStep.Components: DrawComponents(g); break;
                case InstallerStep.Location: DrawLocation(g); break;
                case InstallerStep.Installing: DrawInstalling(g); break;
                case InstallerStep.Completed: DrawCompleted(g); break;
            }
        }

        private void DrawWelcome(Graphics g)
        {
            if (albumArt != null)
            {
                DrawImageCover(g, albumArt, new Rectangle(292, 0, Width - 292, Height), true);
                using (var veil = new LinearGradientBrush(new Rectangle(290, 0, 220, Height), Color.FromArgb(255, 239, 235, 228), Color.FromArgb(0, 239, 235, 228), 0f))
                {
                    veil.WrapMode = WrapMode.TileFlipX;
                    g.FillRectangle(veil, 290, 0, 218, Height);
                }
            }
            DrawLabel(g, "Instalar\nMoodm", 34, 64, 78, true, Color.FromArgb(14, 14, 13));
            DrawLabel(g, "Tu experiencia musical,\nahora en tu escritorio.", 11, 66, 201, false, Color.FromArgb(36, 35, 33));
            using (var pen = new Pen(Color.FromArgb(64, 61, 57), 1)) g.DrawLine(pen, 67, 263, 95, 263);
            DrawLabel(g, "Versión " + Version + " · Windows 10/11", 8, 64, 353, false, Color.FromArgb(95, 91, 85));
        }

        private void DrawType(Graphics g)
        {
            DrawLabel(g, "Tipo de instalación", 28, 64, 60, true, Color.FromArgb(18, 17, 16));
            DrawLabel(g, "Elige cómo deseas instalar Moodm.", 10, 66, 105, false, Color.FromArgb(68, 65, 60));
            DrawProgress(g, 0);
        }

        private void DrawComponents(Graphics g)
        {
            DrawLabel(g, "Componentes", 28, 64, 58, true, Color.FromArgb(18, 17, 16));
            DrawLabel(g, customInstall ? "Selecciona los módulos que deseas instalar." : "La selección recomendada está preparada para tu equipo.", 10, 66, 103, false, Color.FromArgb(68, 65, 60));
            DrawComponentCaption(g, "Aplicación principal", "Requerido · Reproductor, biblioteca y perfiles.", 65, 150);
            DrawComponentCaption(g, "Integración de audio", "Widget, detector multimedia y letras.", 65, 197);
            DrawComponentCaption(g, "Inicio y accesos", "Atajos del sistema y arranque opcional.", 65, 244);
            if (smokeTexture != null) DrawImageCover(g, smokeTexture, new Rectangle(526, 112, 178, 180), true);
            DrawProgress(g, 1);
        }

        private void DrawLocation(Graphics g)
        {
            DrawLabel(g, "Ubicación de instalación", 26, 56, 63, true, Color.FromArgb(18, 17, 16));
            DrawLabel(g, "Selecciona la carpeta donde se instalará Moodm.", 10, 58, 105, false, Color.FromArgb(68, 65, 60));
            long available = 0;
            try { available = new DriveInfo(Path.GetPathRoot(installDirectory)).AvailableFreeSpace; } catch { }
            DrawLabel(g, "Espacio requerido: aprox. 440 MB\nEspacio disponible: " + (available > 0 ? (available / (1024L * 1024 * 1024)) + " GB" : "se comprobará al instalar"), 9, 58, 229, false, Color.FromArgb(76, 72, 66));
            if (smokeTexture != null) DrawImageCover(g, smokeTexture, new Rectangle(574, 103, 130, 164), true);
            DrawProgress(g, 2);
        }

        private void DrawInstalling(Graphics g)
        {
            DrawLabel(g, isError ? "Instalación detenida" : "Instalando Moodm", 28, 62, 76, true, Color.FromArgb(18, 17, 16));
            DrawLabel(g, isError ? detailText : "Esto puede tomar unos minutos.", 10, 64, 120, false, isError ? Color.FromArgb(128, 54, 49) : Color.FromArgb(68, 65, 60));
            if (smokeTexture != null) DrawImageCover(g, smokeTexture, new Rectangle(505, 58, 199, 215), true);
            using (var track = new SolidBrush(Color.FromArgb(42, 40, 37))) g.FillRectangle(track, 64, 190, 387, 7);
            int fill = (int)(387 * currentProgress / 100.0);
            if (fill > 0) using (var active = new SolidBrush(Color.FromArgb(15, 15, 14))) g.FillRectangle(active, 64, 190, fill, 7);
            DrawLabel(g, statusText, 9, 64, 208, false, Color.FromArgb(54, 52, 48));
            DrawLabel(g, ((int)currentProgress) + "%", 9, 419, 208, false, Color.FromArgb(26, 25, 23));
            DrawProgress(g, 3);
        }

        private void DrawCompleted(Graphics g)
        {
            using (var pen = new Pen(Color.FromArgb(27, 27, 26), 1.4f))
            {
                g.DrawEllipse(pen, 58, 77, 43, 43);
                g.DrawLines(pen, new Point[] { new Point(69, 98), new Point(78, 107), new Point(93, 89) });
            }
            DrawLabel(g, "Instalación\ncompletada", 30, 121, 66, true, Color.FromArgb(18, 17, 16));
            DrawLabel(g, "Moodm se ha instalado correctamente.", 10, 124, 156, false, Color.FromArgb(68, 65, 60));
            DrawLabel(g, "Tu base de datos y preferencias existentes\nse conservaron intactas.", 9, 61, 218, false, Color.FromArgb(90, 85, 79));
            if (albumArt != null) DrawImageCover(g, albumArt, new Rectangle(575, 55, 145, 259), true);
            DrawProgress(g, 4);
        }

        private void DrawComponentCaption(Graphics g, string title, string subtitle, int x, int y)
        {
            DrawLabel(g, title, 10, x + 30, y, false, Color.FromArgb(28, 27, 25));
            DrawLabel(g, subtitle, 8, x + 30, y + 18, false, Color.FromArgb(89, 84, 78));
        }

        private void DrawProgress(Graphics g, int active)
        {
            string[] labels = { "Tipo", "Componentes", "Ubicación", "Instalar" };
            int start = 255, step = 97, y = Height - 34;
            using (var pen = new Pen(Color.FromArgb(104, 99, 92), 1)) g.DrawLine(pen, start, y - 7, start + step * 3, y - 7);
            for (int i = 0; i < labels.Length; i++)
            {
                int x = start + step * i;
                using (var brush = new SolidBrush(i <= active ? Color.FromArgb(18, 18, 17) : Color.FromArgb(239, 235, 228))) g.FillEllipse(brush, x - 5, y - 12, 10, 10);
                using (var pen = new Pen(Color.FromArgb(86, 82, 76), 1)) g.DrawEllipse(pen, x - 5, y - 12, 10, 10);
                DrawLabel(g, labels[i], 7, x - 19, y + 1, false, Color.FromArgb(68, 65, 60));
            }
        }

        private void DrawWindowMarks(Graphics g)
        {
            using (var pen = new Pen(Color.FromArgb(46, 44, 41), 1))
            {
                g.DrawLine(pen, Width - 98, 23, Width - 89, 23);
                g.DrawRectangle(pen, Width - 68, 19, 8, 8);
            }
        }

        private void DrawPaperGrain(Graphics g)
        {
            using (var pen = new Pen(Color.FromArgb(7, 40, 37, 32), 1))
                for (int y = 3; y < Height; y += 9) g.DrawLine(pen, 0, y, Width, y + 1);
        }

        private static void DrawImageCover(Graphics g, Image image, Rectangle target, bool monochrome)
        {
            float scale = Math.Max((float)target.Width / image.Width, (float)target.Height / image.Height);
            int sourceWidth = Math.Max(1, (int)(target.Width / scale));
            int sourceHeight = Math.Max(1, (int)(target.Height / scale));
            int sourceX = Math.Max(0, (image.Width - sourceWidth) / 2);
            int sourceY = Math.Max(0, (image.Height - sourceHeight) / 2);
            using (var attrs = new ImageAttributes())
            {
                if (monochrome)
                {
                    var matrix = new ColorMatrix(new float[][] {
                        new float[] {.3f,.3f,.3f,0,0}, new float[] {.59f,.59f,.59f,0,0}, new float[] {.11f,.11f,.11f,0,0},
                        new float[] {0,0,0,1,0}, new float[] {0,0,0,0,1}
                    });
                    attrs.SetColorMatrix(matrix);
                }
                g.DrawImage(image, target, sourceX, sourceY, sourceWidth, sourceHeight, GraphicsUnit.Pixel, attrs);
            }
        }

        private static void DrawLabel(Graphics g, string text, float size, float x, float y, bool serif, Color color)
        {
            using (var font = new Font(serif ? "Georgia" : "Segoe UI", size, FontStyle.Regular))
            using (var brush = new SolidBrush(color)) g.DrawString(text, font, brush, x, y);
        }
    }

    internal sealed class InstallerChoiceButton : Button
    {
        private bool selected;
        public string Title { get; set; }
        public string Subtitle { get; set; }
        public bool Selected { get { return selected; } set { selected = value; Invalidate(); } }
        public InstallerChoiceButton()
        {
            SetStyle(ControlStyles.SupportsTransparentBackColor | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
            FlatStyle = FlatStyle.Flat; FlatAppearance.BorderSize = 0; BackColor = Color.Transparent; Cursor = Cursors.Hand;
        }
        protected override void OnPaintBackground(PaintEventArgs e)
        {
            var parent = Parent as InstallerForm;
            if (parent == null) { base.OnPaintBackground(e); return; }
            var saved = e.Graphics.Save(); e.Graphics.TranslateTransform(-Left, -Top); parent.PaintCinematic(e.Graphics); e.Graphics.Restore(saved);
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            OnPaintBackground(e);
            var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias;
            var rect = new Rectangle(1, 1, Width - 3, Height - 3);
            using (var brush = new SolidBrush(Selected ? Color.FromArgb(18, 18, 17) : Color.FromArgb(238, 234, 227))) g.FillRectangle(brush, rect);
            using (var pen = new Pen(Color.FromArgb(Selected ? 18 : 108, Selected ? 18 : 103, Selected ? 17 : 95), 1)) g.DrawRectangle(pen, rect);
            using (var title = new Font("Georgia", 15f)) using (var text = new SolidBrush(Selected ? Color.FromArgb(242, 238, 232) : Color.FromArgb(29, 28, 26))) g.DrawString(Title, title, text, 24, 48);
            using (var sub = new Font("Segoe UI", 9f)) using (var text = new SolidBrush(Selected ? Color.FromArgb(200, 196, 190) : Color.FromArgb(65, 62, 58))) g.DrawString(Subtitle, sub, text, 25, 82);
            using (var pen = new Pen(Selected ? Color.FromArgb(241, 237, 231) : Color.FromArgb(48, 46, 43), 1.4f))
            {
                g.DrawLine(pen, 26, 26, 46, 26); g.DrawLine(pen, 36, 17, 36, 35);
                if (Selected) { g.DrawEllipse(pen, Width - 28, 14, 15, 15); g.DrawLines(pen, new Point[] { new Point(Width - 24, 21), new Point(Width - 21, 24), new Point(Width - 16, 18) }); }
            }
        }
    }

    internal sealed class GlassButton : Button
    {
        private readonly bool primary;
        public GlassButton(bool primary)
        {
            this.primary = primary;
            SetStyle(ControlStyles.SupportsTransparentBackColor | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
            FlatStyle = FlatStyle.Flat; FlatAppearance.BorderSize = 0; BackColor = Color.Transparent; Cursor = Cursors.Hand;
        }
        protected override void OnPaintBackground(PaintEventArgs e)
        {
            var parent = Parent as InstallerForm;
            if (parent == null) { base.OnPaintBackground(e); return; }
            var saved = e.Graphics.Save(); e.Graphics.TranslateTransform(-Left, -Top); parent.PaintCinematic(e.Graphics); e.Graphics.Restore(saved);
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            OnPaintBackground(e);
            var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias;
            var rect = new Rectangle(1, 1, Width - 3, Height - 3);
            using (var brush = new SolidBrush(primary ? Color.FromArgb(16, 16, 15) : Color.FromArgb(239, 235, 228))) g.FillRectangle(brush, rect);
            using (var pen = new Pen(Color.FromArgb(92, 88, 82), 1)) g.DrawRectangle(pen, rect);
            TextRenderer.DrawText(g, Text, Font, rect, primary ? Color.FromArgb(245, 241, 235) : Color.FromArgb(27, 26, 24), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
            if (Focused) ControlPaint.DrawFocusRectangle(g, new Rectangle(6, 6, Width - 12, Height - 12));
        }
    }
}
