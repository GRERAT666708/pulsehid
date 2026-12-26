cask "pulsehid" do
  version "0.3.0"
  sha256 "fd3d11bb71d71426709f2681cf89aea80990667530226db229daa33125241f5a"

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
