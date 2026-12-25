#!/usr/bin/env swift
// 100% original clean-room CoreGraphics renderer for PulseHID macOS App Icon (.icns)
// and macOS Menu Bar Monochrome Template Icon (tray-template.png).

import AppKit
import CoreGraphics
import Foundation

func ensureDir(_ path: String) {
    try? FileManager.default.createDirectory(atPath: path, withIntermediateDirectories: true)
}

func savePNG(_ image: CGImage, to path: String) {
    let url = URL(fileURLWithPath: path)
    guard let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) else {
        fputs("Failed to create PNG destination: \(path)\n", stderr)
        exit(1)
    }
    CGImageDestinationAddImage(dest, image, nil)
    if !CGImageDestinationFinalize(dest) {
        fputs("Failed to finalize PNG: \(path)\n", stderr)
        exit(1)
    }
}

func makeContext(size: Int) -> CGContext {
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    let ctx = CGContext(
        data: nil,
        width: size,
        height: size,
        bitsPerComponent: 8,
        bytesPerRow: size * 4,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    )!
    ctx.setAllowsAntialiasing(true)
    ctx.setShouldAntialias(true)
    ctx.interpolationQuality = .high
    return ctx
}

/// Draws Apple HIG compliant dark-graphite macOS squircle App Icon with luminous
/// blue-emerald magnetic Hall-effect pulse rings and precision central node.
func renderAppIcon(size: Int) -> CGImage {
    let s = CGFloat(size)
    let ctx = makeContext(size: size)
    let cs = CGColorSpaceCreateDeviceRGB()

    // Apple HIG safe area: ~824/1024 inside 1024px canvas
    let inset = s * 0.097
    let box = CGRect(x: inset, y: inset, width: s - inset * 2, height: s - inset * 2)
    let radius = box.width * 0.225
    let squircle = CGPath(roundedRect: box, cornerWidth: radius, cornerHeight: radius, transform: nil)

    // Soft studio drop shadow
    ctx.saveGState()
    ctx.setShadow(
        offset: CGSize(width: 0, height: -s * 0.018),
        blur: s * 0.036,
        color: CGColor(colorSpace: cs, components: [0, 0, 0, 0.42])
    )
    ctx.addPath(squircle)
    ctx.setFillColor(CGColor(colorSpace: cs, components: [0.11, 0.12, 0.145, 1.0])!)
    ctx.fillPath()
    ctx.restoreGState()

    // Clip to squircle body
    ctx.saveGState()
    ctx.addPath(squircle)
    ctx.clip()

    // Brushed Dark Graphite Anodized Base Gradient (top lighter -> deep studio charcoal)
    let bgColors = [
        CGColor(colorSpace: cs, components: [0.20, 0.215, 0.255, 1.0])!,
        CGColor(colorSpace: cs, components: [0.115, 0.125, 0.15, 1.0])!,
        CGColor(colorSpace: cs, components: [0.075, 0.082, 0.10, 1.0])!,
    ] as CFArray
    let bgGrad = CGGradient(colorsSpace: cs, colors: bgColors, locations: [0.0, 0.55, 1.0])!
    ctx.drawLinearGradient(
        bgGrad,
        start: CGPoint(x: s * 0.5, y: box.maxY),
        end: CGPoint(x: s * 0.5, y: box.minY),
        options: []
    )

    // Subtle radial magnetic-blue & emerald studio ambient glow behind emblem
    let cx = s * 0.5
    let cy = s * 0.5
    let glowColors = [
        CGColor(colorSpace: cs, components: [0.04, 0.52, 1.0, 0.28])!,
        CGColor(colorSpace: cs, components: [0.19, 0.82, 0.35, 0.12])!,
        CGColor(colorSpace: cs, components: [0.04, 0.52, 1.0, 0.0])!,
    ] as CFArray
    let glowGrad = CGGradient(colorsSpace: cs, colors: glowColors, locations: [0.0, 0.52, 1.0])!
    ctx.drawRadialGradient(
        glowGrad,
        startCenter: CGPoint(x: cx, y: cy),
        startRadius: 0,
        endCenter: CGPoint(x: cx, y: cy),
        endRadius: box.width * 0.48,
        options: []
    )

    // Concentric Hall-Effect precision rings
    let ringSpecs: [(CGFloat, CGFloat, CGFloat)] = [
        (0.355, 0.012, 0.16),
        (0.265, 0.014, 0.30),
    ]
    for (rFrac, wFrac, alpha) in ringSpecs {
        ctx.setStrokeColor(CGColor(colorSpace: cs, components: [0.65, 0.82, 1.0, alpha])!)
        ctx.setLineWidth(max(1.0, box.width * wFrac))
        ctx.addEllipse(in: CGRect(
            x: cx - box.width * rFrac,
            y: cy - box.width * rFrac,
            width: box.width * rFrac * 2,
            height: box.width * rFrac * 2
        ))
        ctx.strokePath()
    }

    // Precision glowing magnetic pulse waveform (Apple Blue #0A84FF -> Emerald #30D158)
    let wave = CGMutablePath()
    let leftX = cx - box.width * 0.33
    let rightX = cx + box.width * 0.33
    let wSpan = rightX - leftX
    wave.move(to: CGPoint(x: leftX, y: cy))
    wave.addLine(to: CGPoint(x: leftX + wSpan * 0.24, y: cy))
    wave.addLine(to: CGPoint(x: leftX + wSpan * 0.34, y: cy - box.height * 0.115))
    wave.addLine(to: CGPoint(x: leftX + wSpan * 0.48, y: cy + box.height * 0.22))
    wave.addLine(to: CGPoint(x: leftX + wSpan * 0.62, y: cy - box.height * 0.165))
    wave.addLine(to: CGPoint(x: leftX + wSpan * 0.72, y: cy + box.height * 0.055))
    wave.addLine(to: CGPoint(x: leftX + wSpan * 0.80, y: cy))
    wave.addLine(to: CGPoint(x: rightX, y: cy))

    let strokeWidth = max(1.6, box.width * 0.068)
    let strokedWave = wave.copy(
        strokingWithWidth: strokeWidth,
        lineCap: .round,
        lineJoin: .round,
        miterLimit: 4
    )

    // Soft neon bloom under waveform
    ctx.saveGState()
    ctx.setShadow(
        offset: .zero,
        blur: max(2.0, box.width * 0.055),
        color: CGColor(colorSpace: cs, components: [0.12, 0.72, 0.95, 0.72])
    )
    ctx.addPath(strokedWave)
    ctx.setFillColor(CGColor(colorSpace: cs, components: [0.06, 0.56, 1.0, 0.9])!)
    ctx.fillPath()
    ctx.restoreGState()

    // Gradient fill inside crisp waveform
    ctx.saveGState()
    ctx.addPath(strokedWave)
    ctx.clip()
    let waveColors = [
        CGColor(colorSpace: cs, components: [0.08, 0.55, 1.0, 1.0])!,
        CGColor(colorSpace: cs, components: [0.14, 0.80, 0.82, 1.0])!,
        CGColor(colorSpace: cs, components: [0.19, 0.84, 0.44, 1.0])!,
    ] as CFArray
    let waveGrad = CGGradient(colorsSpace: cs, colors: waveColors, locations: [0.0, 0.52, 1.0])!
    ctx.drawLinearGradient(
        waveGrad,
        start: CGPoint(x: leftX, y: cy),
        end: CGPoint(x: rightX, y: cy),
        options: []
    )
    ctx.restoreGState()

    // Crisp luminous sensor endpoint dots
    let dotR = max(1.2, box.width * 0.032)
    ctx.setFillColor(CGColor(colorSpace: cs, components: [0.55, 0.82, 1.0, 1.0])!)
    ctx.fillEllipse(in: CGRect(x: leftX - dotR, y: cy - dotR, width: dotR * 2, height: dotR * 2))
    ctx.setFillColor(CGColor(colorSpace: cs, components: [0.46, 0.96, 0.62, 1.0])!)
    ctx.fillEllipse(in: CGRect(x: rightX - dotR, y: cy - dotR, width: dotR * 2, height: dotR * 2))

    // Top specular glass hairline rim
    ctx.setStrokeColor(CGColor(colorSpace: cs, components: [1.0, 1.0, 1.0, 0.14])!)
    ctx.setLineWidth(max(1.0, box.width * 0.012))
    ctx.addPath(squircle)
    ctx.strokePath()

    ctx.restoreGState()
    return ctx.makeImage()!
}

/// Renders a crisp 44x44 (@2x 22pt) monochrome black-with-alpha macOS Menu Bar Template Icon.
/// macOS automatically adapts template icons to Light & Dark menu bars.
func renderTrayTemplateIcon(size: Int) -> CGImage {
    let s = CGFloat(size)
    let ctx = makeContext(size: size)
    let cs = CGColorSpaceCreateDeviceRGB()
    let black = CGColor(colorSpace: cs, components: [0, 0, 0, 1.0])!

    // Rounded technical pill badge outline with crisp magnetic pulse stroke inside
    let pad = s * 0.12
    let rect = CGRect(x: pad, y: s * 0.18, width: s - pad * 2, height: s * 0.64)
    let outline = CGPath(roundedRect: rect, cornerWidth: s * 0.16, cornerHeight: s * 0.16, transform: nil)
    ctx.addPath(outline)
    ctx.setStrokeColor(black)
    ctx.setLineWidth(s * 0.075)
    ctx.strokePath()

    let cy = s * 0.5
    let lx = rect.minX + rect.width * 0.15
    let rx = rect.maxX - rect.width * 0.15
    let w = rx - lx
    ctx.beginPath()
    ctx.move(to: CGPoint(x: lx, y: cy))
    ctx.addLine(to: CGPoint(x: lx + w * 0.24, y: cy))
    ctx.addLine(to: CGPoint(x: lx + w * 0.42, y: cy + rect.height * 0.26))
    ctx.addLine(to: CGPoint(x: lx + w * 0.60, y: cy - rect.height * 0.26))
    ctx.addLine(to: CGPoint(x: lx + w * 0.76, y: cy))
    ctx.addLine(to: CGPoint(x: rx, y: cy))
    ctx.setLineWidth(s * 0.085)
    ctx.setLineCap(.round)
    ctx.setLineJoin(.round)
    ctx.setStrokeColor(black)
    ctx.strokePath()

    return ctx.makeImage()!
}

let iconsDir = "apps/desktop/src-tauri/icons"
let iconsetDir = "\(iconsDir)/PulseHID.iconset"
ensureDir(iconsDir)
ensureDir(iconsetDir)

let entries: [(String, Int)] = [
    ("icon_16x16.png", 16),
    ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32),
    ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128),
    ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256),
    ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512),
    ("icon_512x512@2x.png", 1024),
]

for (filename, px) in entries {
    let img = renderAppIcon(size: px)
    savePNG(img, to: "\(iconsetDir)/\(filename)")
}

// Primary 512px PNG fallback + 44px (@2x 22pt) monochrome menu bar template icon
savePNG(renderAppIcon(size: 512), to: "\(iconsDir)/icon.png")
savePNG(renderTrayTemplateIcon(size: 44), to: "\(iconsDir)/tray-template.png")

print("Generated iconset PNGs, icon.png, and tray-template.png in \(iconsDir)")
