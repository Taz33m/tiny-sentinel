"""Fetch immutable inputs outside the checkout and verify exact bytes."""
import hashlib
import io
from pathlib import Path
import sys
import urllib.request
import zipfile

nab = "https://raw.githubusercontent.com/numenta/NAB/ea702d75cc2258d9d7dd35ca8e5e2539d71f3140/"
air = "https://archive.ics.uci.edu/static/public/360/air+quality.zip"
sources = [
    (nab + "data/realKnownCause/machine_temperature_system_failure.csv", "92bf5b87fc7f9bba8ca0b7ec63ccaac8cb4a1371a258e8c29a10ae9c018d82a4"),
    (nab + "data/realKnownCause/ambient_temperature_system_failure.csv", "230b68ccca20f59d562afd5d24ad52939c9b784386bed0054018358bf9120581"),
    (nab + "labels/combined_windows.json", "1e1fbc4601321aad8d0f8b3784c8134299379f68f6c1f7777565f8ffd57ab6b1"),
    (air, "13277ae5d8581e80b7be09d47c7d3d06fe9b8e957078f2cf6e859f955e62f996"),
]
out = Path(sys.argv[1])
out.mkdir(exist_ok=True, parents=True)
for url, digest in sources:
    name = "AirQualityUCI.csv" if url == air else url.split("/")[-1]
    target = out / name
    if target.exists():
        data = target.read_bytes()
    else:
        with urllib.request.urlopen(url, timeout=60) as response:
            data = response.read()
        if url == air:
            data = zipfile.ZipFile(io.BytesIO(data)).read(name)
    if hashlib.sha256(data).hexdigest() != digest:
        sys.exit(f"Unexpected bytes for {target}")
    if not target.exists():
        target.write_bytes(data)
    print(name, "verified")
