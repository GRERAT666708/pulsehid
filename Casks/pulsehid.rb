cask "pulsehid" do
  version "0.1.0"
  sha256 "9e2791d2202b970b6e3ad58ec8125880dc0cc1e7a07091b2572de2ae6b8a68ac"

  url "https://github.com/GRERAT666708/pulsehid/releases/download/v#{version}/PulseHID_#{version}_universal.dmg"
  name "PulseHID"
  desc "Open-source macOS & WebHID configurator for mice and Hall-Effect magnetic keyboards"
  homepage "https://github.com/GRERAT666708/pulsehid"

  depends_on macos: ">= :monterey"

  app "PulseHID.app"

  zap trash: [
    "~/Library/Application Support/io.github.grerat666708.pulsehid",
    "~/Library/Caches/io.github.grerat666708.pulsehid",
    "~/Library/Preferences/io.github.grerat666708.pulsehid.plist",
    "~/Library/WebKit/io.github.grerat666708.pulsehid",
  ]
end
