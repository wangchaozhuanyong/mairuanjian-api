import AppKit

struct ComparisonPair {
  let issue: String
  let before: String
  let after: String
}

let root = "/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/layout-standard"
let pairs = [
  ComparisonPair(
    issue: "状态条：移除无效滚动槽，改为等宽 Grid",
    before: "/var/folders/y2/73zzsdhn3d78m_qqhkb2lrq80000gn/T/codex-clipboard-8015f0c5-2d89-4cd5-9e5e-fc28aba80fbb.png",
    after: "\(root)/impl-renewals-status-strip-1920.png"
  ),
  ComparisonPair(
    issue: "数据表：表头自动填满容器",
    before: "/var/folders/y2/73zzsdhn3d78m_qqhkb2lrq80000gn/T/codex-clipboard-c90c9746-ed55-448c-90b7-2fc5c5afc555.png",
    after: "\(root)/impl-renewals-table-head-1920.png"
  ),
  ComparisonPair(
    issue: "筛选栏：搜索吸收空间，操作组靠右",
    before: "/var/folders/y2/73zzsdhn3d78m_qqhkb2lrq80000gn/T/codex-clipboard-45a58966-47ff-495c-bee9-4e888005acf3.png",
    after: "\(root)/impl-renewals-toolbar-1920.png"
  ),
  ComparisonPair(
    issue: "标题说明：问号提示替代副标题，删除无效按钮",
    before: "/var/folders/y2/73zzsdhn3d78m_qqhkb2lrq80000gn/T/codex-clipboard-07848c97-8c3c-4ed5-8c9a-ad2d8b55d1de.png",
    after: "\(root)/impl-order-entry-headings-1440.png"
  ),
]

let canvasWidth: CGFloat = 1800
let margin: CGFloat = 28
let gutter: CGFloat = 16
let headingHeight: CGFloat = 42
let labelHeight: CGFloat = 28
let imageHeight: CGFloat = 154
let rowGap: CGFloat = 20
let rowHeight = headingHeight + labelHeight + imageHeight + 22
let canvasHeight = margin * 2 + CGFloat(pairs.count) * rowHeight + CGFloat(pairs.count - 1) * rowGap
let panelWidth = (canvasWidth - margin * 2 - gutter) / 2

func drawText(_ text: String, in rect: NSRect, size: CGFloat, weight: NSFont.Weight, color: NSColor) {
  let style = NSMutableParagraphStyle()
  style.lineBreakMode = .byTruncatingTail
  let attributes: [NSAttributedString.Key: Any] = [
    .font: NSFont.systemFont(ofSize: size, weight: weight),
    .foregroundColor: color,
    .paragraphStyle: style,
  ]
  text.draw(in: rect, withAttributes: attributes)
}

func drawImage(path: String, in rect: NSRect) {
  guard let image = NSImage(contentsOfFile: path) else {
    drawText("图片读取失败：\(path)", in: rect.insetBy(dx: 12, dy: 12), size: 13, weight: .regular, color: .systemRed)
    return
  }

  let scale = min(rect.width / image.size.width, rect.height / image.size.height)
  let size = NSSize(width: image.size.width * scale, height: image.size.height * scale)
  let target = NSRect(
    x: rect.midX - size.width / 2,
    y: rect.midY - size.height / 2,
    width: size.width,
    height: size.height
  )
  image.draw(in: target, from: .zero, operation: .sourceOver, fraction: 1)
}

let canvas = NSImage(size: NSSize(width: canvasWidth, height: canvasHeight))
canvas.lockFocus()

NSColor(calibratedWhite: 0.94, alpha: 1).setFill()
NSBezierPath(rect: NSRect(x: 0, y: 0, width: canvasWidth, height: canvasHeight)).fill()

for (index, pair) in pairs.enumerated() {
  let rowTop = canvasHeight - margin - CGFloat(index) * (rowHeight + rowGap)
  let rowRect = NSRect(x: margin, y: rowTop - rowHeight, width: canvasWidth - margin * 2, height: rowHeight)

  NSColor.white.setFill()
  let rowPath = NSBezierPath(roundedRect: rowRect, xRadius: 12, yRadius: 12)
  rowPath.fill()
  NSColor(calibratedRed: 0.84, green: 0.88, blue: 0.93, alpha: 1).setStroke()
  rowPath.lineWidth = 1
  rowPath.stroke()

  drawText(
    pair.issue,
    in: NSRect(x: rowRect.minX + 16, y: rowTop - 34, width: rowRect.width - 32, height: 24),
    size: 18,
    weight: .semibold,
    color: NSColor(calibratedRed: 0.09, green: 0.13, blue: 0.2, alpha: 1)
  )

  let leftX = rowRect.minX + 16
  let rightX = leftX + panelWidth + gutter
  let labelY = rowTop - headingHeight - 24
  drawText("修复前", in: NSRect(x: leftX, y: labelY, width: panelWidth, height: 20), size: 14, weight: .semibold, color: .systemRed)
  drawText("修复后", in: NSRect(x: rightX, y: labelY, width: panelWidth, height: 20), size: 14, weight: .semibold, color: .systemGreen)

  let imageY = rowRect.minY + 16
  let leftImageRect = NSRect(x: leftX, y: imageY, width: panelWidth, height: imageHeight)
  let rightImageRect = NSRect(x: rightX, y: imageY, width: panelWidth, height: imageHeight)
  for rect in [leftImageRect, rightImageRect] {
    NSColor(calibratedWhite: 0.98, alpha: 1).setFill()
    let path = NSBezierPath(roundedRect: rect, xRadius: 8, yRadius: 8)
    path.fill()
    NSColor(calibratedRed: 0.86, green: 0.89, blue: 0.93, alpha: 1).setStroke()
    path.lineWidth = 1
    path.stroke()
  }
  drawImage(path: pair.before, in: leftImageRect.insetBy(dx: 8, dy: 8))
  drawImage(path: pair.after, in: rightImageRect.insetBy(dx: 8, dy: 8))
}

canvas.unlockFocus()

guard
  let tiff = canvas.tiffRepresentation,
  let bitmap = NSBitmapImageRep(data: tiff),
  let png = bitmap.representation(using: .png, properties: [:])
else {
  fatalError("无法生成 PNG")
}

try png.write(to: URL(fileURLWithPath: "\(root)/layout-fix-reference-comparison.png"))
