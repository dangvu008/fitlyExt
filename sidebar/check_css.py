import re
with open('/Users/adm/Desktop/project/fitly-fn/virtual-tryon/apps/extension/sidebar/sidebar.css', 'r') as f:
    content = f.read()

content_no_comments = re.sub(r'/\*.*?\*/', '', content, flags=re.DOTALL)
lines = content_no_comments.split('\n')

open_braces = 0
for i, line in enumerate(lines):
    open_braces += line.count('{')
    open_braces -= line.count('}')
    if open_braces < 0:
        print(f"Error: unmatched closing brace at line {i+1}")
        open_braces = 0

if open_braces != 0:
    print(f"Error: {open_braces} unmatched opening braces by end of file")
else:
    print("No unmatched braces found.")
