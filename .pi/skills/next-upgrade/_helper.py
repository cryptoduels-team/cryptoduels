import base64, sys
b64 = sys.stdin.buffer.read()
content = base64.b64decode(b64).decode("utf-8")
with open(sys.argv[1], "w", encoding="utf-8", newline="
") as f:
    f.write(content)
print(f"Written {len(content)} bytes")
