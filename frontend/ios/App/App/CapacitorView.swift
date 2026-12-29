import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        ZaggleViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Adds the plugins that live in the app itself; Capacitor only finds the ones from npm packages.
class ZaggleViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(GameSoundPlugin())
        bridge?.registerPluginInstance(AppIconPlugin())
        if let router = bridge?.notificationRouter { LaunchNotification.shared.deliver(to: router) }
    }
}
