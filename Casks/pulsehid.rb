cask "pulsehid" do
  version "0.4.0"
  sha256 "4e884f46443ef6050efbe95439b6698030b96abfd95fb5c856ace5a5cb02723b"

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
