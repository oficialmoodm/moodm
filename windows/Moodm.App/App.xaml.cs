using Microsoft.UI.Xaml;
namespace Moodm_App;
public partial class App : Application {
 private Window? window;
 private Mutex? instance;
 private EventWaitHandle? activateExisting;
 public App() { UnhandledException += (_,e) => Log(e.Exception.ToString()); InitializeComponent(); }
 protected override void OnLaunched(LaunchActivatedEventArgs args) {
  try {
   if (Environment.GetCommandLineArgs().Contains("--preview")) { window = new MainWindow(); window.Activate(); return; }
   const string name = @"Local\Moodm.Windows.App";
   instance = new Mutex(true, name, out bool first);
   if (!first) {
    if (!Environment.GetCommandLineArgs().Contains("--background")) {
     try { using var signal = EventWaitHandle.OpenExisting(name + ".Activate"); signal.Set(); } catch (WaitHandleCannotBeOpenedException) { }
    }
    Exit(); return;
   }
   activateExisting = new EventWaitHandle(false, EventResetMode.AutoReset, name + ".Activate");
   window = new MainWindow(); window.Activate();
   _ = Task.Run(() => {
    while (true) {
     activateExisting.WaitOne();
     window.DispatcherQueue.TryEnqueue(() => { window.AppWindow.Show(); window.Activate(); });
    }
   });
  } catch (Exception e) { Log(e.ToString()); throw; }
 }
 private static void Log(string message) { var dir = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Moodm"); System.IO.Directory.CreateDirectory(dir); System.IO.File.AppendAllText(System.IO.Path.Combine(dir,"ui-error.log"),message+Environment.NewLine); }
}
