Add-Type -AssemblyName System.Drawing

$srcPath = 'C:\Users\pc\AppData\Roaming\Qoder\SharedClientCache\cache\images\f110570a\yb1yvacx-65b2711f.png'
$outDir = Join-Path $PSScriptRoot '..\icons'

if (-not (Test-Path $srcPath)) {
    Write-Error "Source image not found: $srcPath"
    exit 1
}

$srcImg = [System.Drawing.Image]::FromFile($srcPath)
Write-Host "Source image: $($srcImg.Width)x$($srcImg.Height)"

$sizes = @(16, 48, 128)

foreach ($size in $sizes) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $bmp.MakeTransparent()
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)

    # Calculate aspect-ratio preserving fit
    $scale = [Math]::Min($size / $srcImg.Width, $size / $srcImg.Height)
    $w = [int]($srcImg.Width * $scale)
    $h = [int]($srcImg.Height * $scale)
    $x = ($size - $w) / 2
    $y = ($size - $h) / 2

    $g.DrawImage($srcImg, $x, $y, $w, $h)
    $g.Dispose()

    $outPath = Join-Path $outDir "icon$size.png"
    $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Host "Wrote $outPath ($($size)x$($size))"
}

$srcImg.Dispose()
Write-Host "Done."
