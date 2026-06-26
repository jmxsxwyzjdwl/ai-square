Add-Type -AssemblyName System.Drawing

$OutDir = Join-Path $PSScriptRoot '..\icons'
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir | Out-Null }

# Colors from panel.css
$BlueLight  = [System.Drawing.Color]::FromArgb(255, 64, 150, 255)   # --primary-hover #4096ff
$BlueDark   = [System.Drawing.Color]::FromArgb(255, 9, 88, 217)     # #0958d9 (json-hl-str)
$Blue       = [System.Drawing.Color]::FromArgb(255, 22, 119, 255)   # --primary #1677ff
$White      = [System.Drawing.Color]::FromArgb(252, 255, 255, 255)
$Green      = [System.Drawing.Color]::FromArgb(230, 82, 196, 26)    # --ok #52c41a
$Gray       = [System.Drawing.Color]::FromArgb(72, 89, 89, 89)      # --text #595959

function Draw-Icon([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAlias
  $g.Clear([System.Drawing.Color]::Transparent)

  $s = $size / 128.0

  # Helper: fill rounded rectangle
  function Fill-RoundedRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$radius, [System.Drawing.Color]$color) {
    $rx = [Math]::Max(0.5, $radius * $s)
    $gp = New-Object System.Drawing.Drawing2D.GraphicsPath
    $gp.AddArc($x, $y, $rx, $rx, 180, 90)
    $gp.AddArc($x + $w - $rx, $y, $rx, $rx, 270, 90)
    $gp.AddArc($x + $w - $rx, $y + $h - $rx, $rx, $rx, 0, 90)
    $gp.AddArc($x, $y + $h - $rx, $rx, $rx, 90, 90)
    $gp.CloseFigure()
    $g.FillPath((New-Object System.Drawing.SolidBrush $color), $gp)
    $gp.Dispose()
  }

  # Helper: scale a coordinate
  function S([float]$v) { return $v * $s }

  # 1 — Background: rounded square with blue gradient
  $bgPath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $r = 28 * $s
  $bgPath.AddArc(0, 0, $r, $r, 180, 90)
  $bgPath.AddArc($size - $r, 0, $r, $r, 270, 90)
  $bgPath.AddArc($size - $r, $size - $r, $r, $r, 0, 90)
  $bgPath.AddArc(0, $size - $r, $r, $r, 90, 90)
  $bgPath.CloseFigure()

  $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Rectangle 0, 0, $size, $size),
    $BlueLight, $BlueDark, 135
  )
  $g.FillPath($bgBrush, $bgPath)
  $bgBrush.Dispose()
  $bgPath.Dispose()

  # 2 — Report card (white rounded rectangle)
  Fill-RoundedRect (S 24) (S 22) (S 64) (S 84) 8 $White

  # Detail layer — only visible at 48px+
  if ($size -ge 40) {

    # 3 — Method badge (green, like .method-get)
    Fill-RoundedRect (S 30) (S 28) (S 20) (S 9) 2 $Green

    # 4 — URL line (gray, next to method badge)
    $urlBrush = New-Object System.Drawing.SolidBrush $Gray
    $g.FillRectangle($urlBrush, (S 54), (S 30), (S 28), (S 4))
    $urlBrush.Dispose()

    # 5 — Braces { } drawn as paths (blue)
    $bracePen = New-Object System.Drawing.Pen($Blue, (S 3.2))
    $bracePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $bracePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round

    # Left brace {
    $lb = New-Object System.Drawing.Drawing2D.GraphicsPath
    $lb.AddBezier((New-Object System.Drawing.PointF (S 56),(S 44)), (New-Object System.Drawing.PointF (S 50),(S 44)), (New-Object System.Drawing.PointF (S 50),(S 44)), (New-Object System.Drawing.PointF (S 50),(S 50)))
    $lb.AddLine((New-Object System.Drawing.PointF (S 50),(S 50)), (New-Object System.Drawing.PointF (S 50),(S 58)))
    $lb.AddBezier((New-Object System.Drawing.PointF (S 50),(S 58)), (New-Object System.Drawing.PointF (S 50),(S 62)), (New-Object System.Drawing.PointF (S 50),(S 62)), (New-Object System.Drawing.PointF (S 46),(S 62)))
    $lb.AddBezier((New-Object System.Drawing.PointF (S 46),(S 62)), (New-Object System.Drawing.PointF (S 50),(S 62)), (New-Object System.Drawing.PointF (S 50),(S 62)), (New-Object System.Drawing.PointF (S 50),(S 66)))
    $lb.AddLine((New-Object System.Drawing.PointF (S 50),(S 66)), (New-Object System.Drawing.PointF (S 50),(S 74)))
    $lb.AddBezier((New-Object System.Drawing.PointF (S 50),(S 74)), (New-Object System.Drawing.PointF (S 50),(S 80)), (New-Object System.Drawing.PointF (S 50),(S 80)), (New-Object System.Drawing.PointF (S 56),(S 80)))
    $g.DrawPath($bracePen, $lb)
    $lb.Dispose()

    # Right brace }
    $rb = New-Object System.Drawing.Drawing2D.GraphicsPath
    $rb.AddBezier((New-Object System.Drawing.PointF (S 58),(S 44)), (New-Object System.Drawing.PointF (S 64),(S 44)), (New-Object System.Drawing.PointF (S 64),(S 44)), (New-Object System.Drawing.PointF (S 64),(S 50)))
    $rb.AddLine((New-Object System.Drawing.PointF (S 64),(S 50)), (New-Object System.Drawing.PointF (S 64),(S 58)))
    $rb.AddBezier((New-Object System.Drawing.PointF (S 64),(S 58)), (New-Object System.Drawing.PointF (S 64),(S 62)), (New-Object System.Drawing.PointF (S 64),(S 62)), (New-Object System.Drawing.PointF (S 68),(S 62)))
    $rb.AddBezier((New-Object System.Drawing.PointF (S 68),(S 62)), (New-Object System.Drawing.PointF (S 64),(S 62)), (New-Object System.Drawing.PointF (S 64),(S 62)), (New-Object System.Drawing.PointF (S 64),(S 66)))
    $rb.AddLine((New-Object System.Drawing.PointF (S 64),(S 66)), (New-Object System.Drawing.PointF (S 64),(S 74)))
    $rb.AddBezier((New-Object System.Drawing.PointF (S 64),(S 74)), (New-Object System.Drawing.PointF (S 64),(S 80)), (New-Object System.Drawing.PointF (S 64),(S 80)), (New-Object System.Drawing.PointF (S 58),(S 80)))
    $g.DrawPath($bracePen, $rb)
    $rb.Dispose()
    $bracePen.Dispose()

    # 6 — Report data lines (blue, subtle)
    $line1 = [System.Drawing.Color]::FromArgb(51, 22, 119, 255)
    $line2 = [System.Drawing.Color]::FromArgb(38, 22, 119, 255)
    $l1 = New-Object System.Drawing.SolidBrush $line1
    $g.FillRectangle($l1, (S 32), (S 86), (S 40), (S 3))
    $l1.Dispose()
    $l2 = New-Object System.Drawing.SolidBrush $line2
    $g.FillRectangle($l2, (S 32), (S 94), (S 30), (S 3))
    $l2.Dispose()
  }

  # 7 — Export arrow (white, pointing right — always visible)
  $penW = [Math]::Max(2, 5.5 * $s)
  $pen = New-Object System.Drawing.Pen($White, $penW)
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round

  $arrowY = S 64
  $g.DrawLine($pen, (S 84), $arrowY, (S 108), $arrowY)
  $g.DrawLine($pen, (S 100), (S 56), (S 108), $arrowY)
  $g.DrawLine($pen, (S 100), (S 72), (S 108), $arrowY)
  $pen.Dispose()

  $g.Dispose()
  return $bmp
}

foreach ($dim in @(16, 48, 128)) {
  $bmp = Draw-Icon $dim
  $path = Join-Path $OutDir "icon$dim.png"
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Host "Wrote $path"
}
Add-Type -AssemblyName System.Drawing

$OutDir = Join-Path $PSScriptRoot '..\icons'
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir | Out-Null }

$BlueLight = [System.Drawing.Color]::FromArgb(255, 64, 150, 255)
$Blue = [System.Drawing.Color]::FromArgb(255, 22, 119, 255)
$White = [System.Drawing.Color]::FromArgb(245, 255, 255, 255)
$WhiteSoft = [System.Drawing.Color]::FromArgb(140, 255, 255, 255)
$WhiteCard = [System.Drawing.Color]::FromArgb(46, 255, 255, 255)

function Draw-Icon([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::Transparent)

  $s = $size / 128.0
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $r = 28 * $s
  $path.AddArc(0, 0, $r, $r, 180, 90)
  $path.AddArc($size - $r, 0, $r, $r, 270, 90)
  $path.AddArc($size - $r, $size - $r, $r, $r, 0, 90)
  $path.AddArc(0, $size - $r, $r, $r, 90, 90)
  $path.CloseFigure()

  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Rectangle 0, 0, $size, $size),
    $BlueLight,
    $Blue,
    135
  )
  $g.FillPath($brush, $path)
  $brush.Dispose()
  $path.Dispose()

  function Fill-RoundedRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$radius, [System.Drawing.Color]$color) {
    $rx = [Math]::Max(0.5, $radius * $s)
    $gp = New-Object System.Drawing.Drawing2D.GraphicsPath
    $gp.AddArc($x, $y, $rx, $rx, 180, 90)
    $gp.AddArc($x + $w - $rx, $y, $rx, $rx, 270, 90)
    $gp.AddArc($x + $w - $rx, $y + $h - $rx, $rx, $rx, 0, 90)
    $gp.AddArc($x, $y + $h - $rx, $rx, $rx, 90, 90)
    $gp.CloseFigure()
    $g.FillPath((New-Object System.Drawing.SolidBrush $color), $gp)
    $gp.Dispose()
  }

  Fill-RoundedRect (38 * $s) (33 * $s) (20 * $s) (62 * $s) 4 $White
  Fill-RoundedRect (78 * $s) (36 * $s) (28 * $s) (56 * $s) 6 $WhiteCard
  Fill-RoundedRect (84 * $s) (48 * $s) (16 * $s) (3 * $s) 1.5 $White
  Fill-RoundedRect (84 * $s) (58 * $s) (12 * $s) (3 * $s) 1.5 $WhiteSoft
  Fill-RoundedRect (84 * $s) (68 * $s) (14 * $s) (3 * $s) 1.5 $WhiteSoft

  $penW = [Math]::Max(1.5, 7 * $s)
  $pen = New-Object System.Drawing.Pen($White, $penW)
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawLine($pen, 70 * $s, 64 * $s, 98 * $s, 64 * $s)
  $g.DrawLine($pen, 86 * $s, 52 * $s, 100 * $s, 64 * $s)
  $g.DrawLine($pen, 86 * $s, 76 * $s, 100 * $s, 64 * $s)
  $pen.Dispose()

  $g.Dispose()
  return $bmp
}

foreach ($dim in @(16, 48, 128)) {
  $bmp = Draw-Icon $dim
  $path = Join-Path $OutDir "icon$dim.png"
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Host "Wrote $path"
}
