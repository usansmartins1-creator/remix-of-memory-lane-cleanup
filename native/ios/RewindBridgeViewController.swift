import Capacitor

/// Use as the bridge controller's custom class in Main.storyboard (module: App).
class RewindBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(RewindPhotosPlugin())
    }
}