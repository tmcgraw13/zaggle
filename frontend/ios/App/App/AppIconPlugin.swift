import Capacitor
import UserNotifications

/// Sets the number in the red circle on the app icon (src/lib/push.ts).
@objc(AppIconPlugin)
public class AppIconPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppIconPlugin"
    public let jsName = "AppIcon"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setCount", returnType: CAPPluginReturnPromise)
    ]

    @objc func setCount(_ call: CAPPluginCall) {
        let count = max(0, call.getInt("count") ?? 0)
        // On the main queue, so it comes after the reset to 0 that emptying the tray queues there.
        DispatchQueue.main.async {
            UNUserNotificationCenter.current().setBadgeCount(count) { error in
                if let error { call.reject("Could not set the count", nil, error) } else { call.resolve() }
            }
        }
    }
}
