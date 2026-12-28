import AVFoundation
import Capacitor
import UIKit

/// Plays the game's synthesized sound effects (src/services/soundService.ts).
///
/// The web view's own Web Audio is muted by silent mode, and the web setting that avoids
/// that stops the player's music. Playing here does neither: the `.playback` category
/// ignores silent mode and `.mixWithOthers` leaves other apps' audio alone.
@objc(GameSoundPlugin)
public class GameSoundPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "GameSoundPlugin"
    public let jsName = "GameSound"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise)
    ]

    /// Everything below is only touched on this queue: starting audio can block for a while.
    private let queue = DispatchQueue(label: "com.tek19.zaggle.sound", qos: .userInteractive)
    private let format = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 1)!
    private var engine: AVAudioEngine?
    private var players: [AVAudioPlayerNode] = []
    private var nextPlayer = 0

    override public func load() {
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(shutDown), name: UIApplication.didEnterBackgroundNotification, object: nil)
        center.addObserver(self, selector: #selector(shutDown), name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
    }

    /// The next sound starts a new engine.
    @objc private func shutDown() {
        queue.async {
            self.engine?.stop()
            self.engine = nil
            self.players = []
        }
    }

    @objc func prepare(_ call: CAPPluginCall) {
        queue.async {
            do {
                try self.startIfNeeded()
                call.resolve()
            } catch {
                call.reject("Could not start audio", nil, error)
            }
        }
    }

    @objc func play(_ call: CAPPluginCall) {
        let notes = (call.getArray("notes") ?? []).compactMap { ($0 as? JSObject).flatMap(Note.init) }
        queue.async {
            guard let buffer = self.render(notes) else {
                call.reject("No notes to play")
                return
            }
            do {
                try self.startIfNeeded()
                // Several players, so a new sound doesn't cut off the last one.
                let player = self.players[self.nextPlayer]
                self.nextPlayer = (self.nextPlayer + 1) % self.players.count
                player.scheduleBuffer(buffer, at: nil, options: .interrupts)
                player.play()
                call.resolve()
            } catch {
                call.reject("Could not play sound", nil, error)
            }
        }
    }

    /// Also restarts after a call, an alarm or a headphone change, which all stop the engine.
    private func startIfNeeded() throws {
        if let engine, engine.isRunning { return }

        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try session.setActive(true)

        let engine = AVAudioEngine()
        let players = (0..<8).map { _ in AVAudioPlayerNode() }
        for player in players {
            engine.attach(player)
            engine.connect(player, to: engine.mainMixerNode, format: format)
        }
        engine.prepare()
        try engine.start()
        self.engine = engine
        self.players = players
        self.nextPlayer = 0
    }

    private func render(_ notes: [Note]) -> AVAudioPCMBuffer? {
        let rate = format.sampleRate
        guard let length = notes.map({ $0.start + $0.duration }).max(),
              let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(length * rate) + 1),
              let samples = buffer.floatChannelData?[0] else { return nil }
        buffer.frameLength = buffer.frameCapacity
        let total = Int(buffer.frameLength)
        for i in 0..<total { samples[i] = 0 }

        for note in notes {
            let first = Int(note.start * rate)
            let count = min(Int(note.duration * rate), total - first)
            var phase = 0.0
            for i in 0..<max(count, 0) {
                let t = Double(i) / rate
                let step = note.frequency(at: t) / rate
                samples[first + i] += Float(note.wave(phase, step) * note.level(at: t))
                phase += step
                phase -= phase.rounded(.down)
            }
        }
        return buffer
    }
}

/// One tone, with the same shape as `tone()` in soundService.ts gives it in the browser.
private struct Note {
    let freq: Double
    let start: Double
    let duration: Double
    let type: String
    let gain: Double
    let slideTo: Double?

    private static let silence = 0.0001
    private static let attack = 0.01

    init?(_ note: JSObject) {
        func number(_ key: String) -> Double? { (note[key] as? NSNumber)?.doubleValue }
        guard let freq = number("freq"), let start = number("start"),
              let duration = number("duration"), let gain = number("gain"),
              freq > 0, (0...5).contains(start), duration > Note.attack, duration <= 5,
              gain > 0, gain <= 1 else { return nil }
        self.freq = freq
        self.start = start
        self.duration = duration
        self.gain = gain
        type = note["type"] as? String ?? "sine"
        slideTo = number("slideTo").flatMap { $0 > 0 ? $0 : nil }
    }

    func frequency(at t: Double) -> Double {
        guard let slideTo else { return freq }
        return freq * pow(slideTo / freq, t / duration)
    }

    func level(at t: Double) -> Double {
        if t < Note.attack { return Note.silence * pow(gain / Note.silence, t / Note.attack) }
        return gain * pow(Note.silence / gain, (t - Note.attack) / (duration - Note.attack))
    }

    func wave(_ phase: Double, _ step: Double) -> Double {
        switch type {
        case "square":
            let half = (phase + 0.5).truncatingRemainder(dividingBy: 1)
            return (phase < 0.5 ? 1 : -1) + smooth(phase, step) - smooth(half, step)
        case "sawtooth":
            return 2 * phase - 1 - smooth(phase, step)
        case "triangle":
            return 1 - 4 * abs(phase - 0.5)
        default:
            return sin(2 * .pi * phase)
        }
    }

    /// Rounds off a waveform's sudden jumps (PolyBLEP), which would otherwise sound harsh.
    private func smooth(_ phase: Double, _ step: Double) -> Double {
        if phase < step {
            let x = phase / step
            return x + x - x * x - 1
        }
        if phase > 1 - step {
            let x = (phase - 1) / step
            return x * x + x + x + 1
        }
        return 0
    }
}
