// Generates the small, license-clean video fixtures used by Posta's tests.
// Run from the project root:  swift e2e/fixtures/make-posta-fixtures.swift
//
// Each clip is 2 seconds at 30 fps. The background hue shifts every frame and
// a white block slides left to right, so consecutive frames differ. A red
// marker sits in the top-left corner of the *displayed* picture, which lets
// tests check that rotation metadata is honored.

import AVFoundation
import CoreGraphics
import Foundation
import ImageIO

struct Clip {
  let name: String
  let fileType: AVFileType
  let codec: AVVideoCodecType
  let storedWidth: Int
  let storedHeight: Int
  // Clockwise display rotation written into the track matrix.
  let rotation: Int
}

let clips = [
  Clip(name: "posta-clip-h264.mp4", fileType: .mp4, codec: .h264, storedWidth: 640, storedHeight: 800, rotation: 0),
  Clip(name: "posta-clip-hevc.mov", fileType: .mov, codec: .hevc, storedWidth: 640, storedHeight: 800, rotation: 0),
  Clip(name: "posta-clip-rotated.mp4", fileType: .mp4, codec: .h264, storedWidth: 800, storedHeight: 640, rotation: 90),
]

let fps: Int32 = 30
let frameCount = 60
let outputDirectory = URL(fileURLWithPath: CommandLine.arguments.count > 1
  ? CommandLine.arguments[1]
  : "e2e/fixtures")

func drawFrame(_ context: CGContext, clip: Clip, index: Int) {
  let width = CGFloat(clip.storedWidth)
  let height = CGFloat(clip.storedHeight)
  let progress = CGFloat(index) / CGFloat(frameCount - 1)
  // Hue sweep from blue to green.
  context.setFillColor(CGColor(red: 0.1, green: 0.2 + 0.6 * progress, blue: 0.9 - 0.6 * progress, alpha: 1))
  context.fill(CGRect(x: 0, y: 0, width: width, height: height))
  // Moving white block across the displayed width.
  context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
  let block: CGFloat = 120
  if clip.rotation == 90 {
    // Stored frame is landscape; displayed frame is the stored frame rotated
    // 90 degrees clockwise, so displayed x runs along stored y (top to bottom).
    let y = (height - block) * (1 - progress)
    context.fill(CGRect(x: (width - block) / 2, y: y, width: block, height: block))
    // Displayed top-left corner = stored bottom-left (CG origin is bottom-left).
    context.setFillColor(CGColor(red: 1, green: 0, blue: 0, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: 80, height: 80))
  } else {
    let x = (width - block) * progress
    context.fill(CGRect(x: x, y: (height - block) / 2, width: block, height: block))
    context.setFillColor(CGColor(red: 1, green: 0, blue: 0, alpha: 1))
    context.fill(CGRect(x: 0, y: height - 80, width: 80, height: 80))
  }
}

func write(_ clip: Clip) throws {
  let url = outputDirectory.appendingPathComponent(clip.name)
  try? FileManager.default.removeItem(at: url)
  let writer = try AVAssetWriter(outputURL: url, fileType: clip.fileType)
  let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: clip.codec,
    AVVideoWidthKey: clip.storedWidth,
    AVVideoHeightKey: clip.storedHeight,
  ])
  if clip.rotation == 90 {
    input.transform = CGAffineTransform(rotationAngle: .pi / 2)
  }
  let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: clip.storedWidth,
    kCVPixelBufferHeightKey as String: clip.storedHeight,
  ])
  writer.add(input)
  guard writer.startWriting() else { throw writer.error ?? NSError(domain: "posta", code: 1) }
  writer.startSession(atSourceTime: .zero)
  for index in 0..<frameCount {
    while !input.isReadyForMoreMediaData { usleep(1000) }
    guard let pool = adaptor.pixelBufferPool else { throw NSError(domain: "posta", code: 2) }
    var buffer: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer)
    guard let pixelBuffer = buffer else { throw NSError(domain: "posta", code: 3) }
    CVPixelBufferLockBaseAddress(pixelBuffer, [])
    let context = CGContext(
      data: CVPixelBufferGetBaseAddress(pixelBuffer),
      width: clip.storedWidth,
      height: clip.storedHeight,
      bitsPerComponent: 8,
      bytesPerRow: CVPixelBufferGetBytesPerRow(pixelBuffer),
      space: CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    )!
    drawFrame(context, clip: clip, index: index)
    CVPixelBufferUnlockBaseAddress(pixelBuffer, [])
    adaptor.append(pixelBuffer, withPresentationTime: CMTime(value: CMTimeValue(index), timescale: fps))
  }
  input.markAsFinished()
  let done = DispatchSemaphore(value: 0)
  writer.finishWriting { done.signal() }
  done.wait()
  if writer.status != .completed { throw writer.error ?? NSError(domain: "posta", code: 4) }
  print("wrote \(url.path)")
}

// A 4:5 photo with flat color bands: red top half, blue bottom half, and a
// yellow square at the center, so decoded export pixels are predictable.
func writePhoto() throws {
  let width = 1200, height = 1500
  let context = CGContext(
    data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpace(name: CGColorSpace.sRGB)!,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  context.setFillColor(CGColor(srgbRed: 0.18, green: 0.42, blue: 0.91, alpha: 1))
  context.fill(CGRect(x: 0, y: 0, width: width, height: height / 2))
  context.setFillColor(CGColor(srgbRed: 0.91, green: 0.25, blue: 0.18, alpha: 1))
  context.fill(CGRect(x: 0, y: height / 2, width: width, height: height / 2))
  context.setFillColor(CGColor(srgbRed: 1, green: 0.84, blue: 0.2, alpha: 1))
  context.fill(CGRect(x: width / 2 - 150, y: height / 2 - 150, width: 300, height: 300))
  let url = outputDirectory.appendingPathComponent("posta-photo.png")
  guard let destination = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) else {
    throw NSError(domain: "posta", code: 5)
  }
  CGImageDestinationAddImage(destination, context.makeImage()!, nil)
  CGImageDestinationFinalize(destination)
  print("wrote \(url.path)")
}

for clip in clips {
  try write(clip)
}
try writePhoto()
