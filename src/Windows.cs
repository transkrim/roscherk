using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Reflection;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Росчерк")]
[assembly: AssemblyDescription("Подпись и печать на PDF")]
[assembly: AssemblyVersion("1.0.0.0")]

sealed class Window : Form {
    const string Home = "https://roscherk.localhost/";
    readonly WebView2 web = new WebView2();
    bool changed, saving;
    MemoryStream payload;
    string name;

    [DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

    [STAThread]
    static void Main() {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) {}
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Window());
    }

    Window() {
        Text = "Росчерк — Подпись PDF";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.PrimaryScreen.WorkingArea;
        float dpi;
        using(var graphics = Graphics.FromHwnd(IntPtr.Zero)) dpi = graphics.DpiX / 96f;
        Size = new Size(Math.Min((int)(1290*dpi), area.Width), Math.Min((int)(860*dpi), area.Height));
        MinimumSize = new Size(Math.Min((int)(850*dpi),area.Width),Math.Min((int)(565*dpi),area.Height));
        if (area.Width < 1310*dpi || area.Height < 870*dpi) WindowState = FormWindowState.Maximized;
        web.Dock = DockStyle.Fill;
        web.CreationProperties = new CoreWebView2CreationProperties {
            UserDataFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Roscherk","WebView2"),
            IsInPrivateModeEnabled = true,
            AdditionalBrowserArguments = "--disable-background-networking --disable-component-update --disable-sync --no-first-run"
        };
        Controls.Add(web);
        Shown += Start;
        FormClosing += (s,e) => {
            if (saving) {e.Cancel=true;return;}
            if (changed && e.CloseReason == CloseReason.UserClosing)
                e.Cancel = MessageBox.Show(this,"В документе есть несохранённые изменения. Закрыть программу без сохранения?",
                    "Росчерк",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes;
        };
#if TEST
        ShowInTaskbar=false;
        Opacity=0;
        WindowState=FormWindowState.Normal;
#endif
    }

    async void Start(object sender, EventArgs args) {
        try {
            await web.EnsureCoreWebView2Async();
            var core = web.CoreWebView2;
            var settings = core.Settings;
            settings.AreHostObjectsAllowed = false;
            settings.AreDevToolsEnabled = false;
            settings.AreDefaultContextMenusEnabled = false;
            settings.AreBrowserAcceleratorKeysEnabled = false;
            settings.IsZoomControlEnabled = false;
            settings.IsPinchZoomEnabled = false;
            settings.IsStatusBarEnabled = false;
            settings.IsGeneralAutofillEnabled = false;
            settings.IsPasswordAutosaveEnabled = false;
            settings.IsSwipeNavigationEnabled = false;
            core.NewWindowRequested += (s,e) => {e.Handled = true;};
            core.NavigationStarting += (s,e) => {if (e.Uri != Home) e.Cancel=true;};
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (s,e) => {
                if (e.Request.Uri == Home) {
                    var html = Assembly.GetExecutingAssembly().GetManifestResourceStream("editor.html");
                    e.Response = core.Environment.CreateWebResourceResponse(html,200,"OK",
                        "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\n");
                } else if (!e.Request.Uri.StartsWith("blob:") && !e.Request.Uri.StartsWith("data:")) {
                    e.Response = core.Environment.CreateWebResourceResponse(null,403,"Blocked","Content-Type: text/plain");
                }
            };
            core.WebMessageReceived += Receive;
#if TEST
            core.NavigationCompleted += async (s,e) => {
                try {
                    if(!e.IsSuccess)throw new Exception(e.WebErrorStatus.ToString());
                    await core.ExecuteScriptAsync(File.ReadAllText(Path.Combine("tests","native.js")));
                } catch(Exception ex) { TestDone(ex.ToString()); }
            };
#endif
            core.Navigate(Home);
        } catch(Exception ex) {
#if TEST
            TestDone(ex.ToString());
#else
            MessageBox.Show(this,"Не удалось запустить окно WebView2. Откройте автономный файл «Росчерк.html» в Chrome или Edge.\n\n"+ex.Message,
                            "Росчерк",MessageBoxButtons.OK,MessageBoxIcon.Error);
            Close();
#endif
        }
    }

    void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        if(e.Source!=Home || saving)return;
        string data=e.TryGetWebMessageAsString();
#if TEST
        if(data.StartsWith("test:")){TestDone(data.Substring(5));return;}
#endif
        if(data=="dirty" || data=="clean"){changed=data=="dirty";return;}
        if(data.StartsWith("begin:")){
            if(payload!=null)payload.Dispose();
            name=Path.GetFileName(data.Substring(6));
            payload=new MemoryStream();
        } else if(payload!=null && data.StartsWith("data:")){
            byte[] chunk=Convert.FromBase64String(data.Substring(5));
            payload.Write(chunk,0,chunk.Length);
        } else if(payload!=null && data=="end"){
            saving=true;
            BeginInvoke(new Action(SaveCopy));
        }
    }

    void SaveCopy() {
        string result="cancel";
        try {
            string path;
#if TEST
            path=Path.Combine("tmp","pdfs","native-"+Guid.NewGuid().ToString("N")+Path.GetExtension(name));
            File.WriteAllText("tmp/native-path.txt",path);
#else
            bool isPng=Path.GetExtension(name).ToLowerInvariant()==".png";
            using(var dialog=new SaveFileDialog()) {
                dialog.Title = "Сохранить новую копию";
                dialog.FileName = name;
                dialog.Filter = isPng ? "Изображение PNG (*.png)|*.png" : "Документ PDF (*.pdf)|*.pdf";
                dialog.DefaultExt = isPng ? "png" : "pdf";
                dialog.OverwritePrompt=false;
                dialog.RestoreDirectory=true;
                for(;;) {
                    if(dialog.ShowDialog(this)!=DialogResult.OK)return;
                    path=dialog.FileName;
                    if(!path.EndsWith("."+dialog.DefaultExt,StringComparison.OrdinalIgnoreCase)) path+="."+dialog.DefaultExt;
                    if(!File.Exists(path))break;
                    MessageBox.Show(this,"Такой файл уже есть. Укажите новое имя, чтобы сохранить оба файла.",
                        "Росчерк",MessageBoxButtons.OK,MessageBoxIcon.Information);
                }
            }
#endif
            using(var stream=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None))payload.WriteTo(stream);
            result="ok";
        } catch(Exception) {result="error";}
        finally {
            payload.Dispose();payload=null;
            saving=false;
            web.CoreWebView2.PostWebMessageAsString(result);
        }
    }
#if TEST
    void TestDone(string message) {
        File.WriteAllText("tmp/native-result.txt",message);
        changed=false;
        BeginInvoke(new Action(Close));
    }
#endif
}
