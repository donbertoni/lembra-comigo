"""Export the demo to one HTML file, with an explicitly local family sandbox."""
import base64
import re
from pathlib import Path

ROOT = Path(__file__).parent
PUBLIC = ROOT / "public"


def data_uri(filename, mime):
    return f"data:{mime};base64," + base64.b64encode((PUBLIC / filename).read_bytes()).decode()


def build(output=None):
    output = Path(output or ROOT / "dist" / "lembra-comigo.html")
    html = (PUBLIC / "index.html").read_text()
    html = re.sub(r'  <link rel="manifest"[^>]*>\n', '', html)
    html = re.sub(r'  <meta (?:property="og:|name="twitter:)[^>]*>\n', '', html)
    html = re.sub(r'  <script src="[^"]+" defer></script>\n', '', html)
    css = (PUBLIC / "styles.css").read_text()
    for font in ["figtree", "fraunces"]:
        css = css.replace(f"/fonts/{font}.ttf", data_uri(f"fonts/{font}.ttf", "font/ttf"))
    css += '\n' + (PUBLIC / 'extensions.css').read_text()
    html = re.sub(r'  <link rel="stylesheet" href="/extensions.css">\n', '', html)
    html = html.replace('<link rel="stylesheet" href="/styles.css">', '<style>' + css + '</style>')
    # Keep the local export's demo data separate from a hosted workspace.
    app = (PUBLIC / "app.js").read_text().replace("entre-notas-", "lembra-comigo-html-")
    scripts = '\n'.join([
        (PUBLIC / "report-model.js").read_text(),
        app,
        (PUBLIC / 'extensions.js').read_text().replace('initialize();', ''),
        (ROOT / "standalone.js").read_text(),
        'initialize();',
    ]).replace('</script', '<\\/script')
    html = html.replace('</body>', '<script>' + scripts + '</script>\n</body>')
    for filename, mime in [('icon.svg', 'image/svg+xml'), ('apple-touch-icon-v2.png', 'image/png'), ('logo-light.png', 'image/png')]:
        html = html.replace('/' + filename, data_uri(filename, mime))
    policy = "default-src 'none'; img-src data:; font-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; media-src blob: data:; object-src 'none'; base-uri 'none'; form-action 'none'"
    html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="' + policy + '">')
    licenses = '\n\n'.join((PUBLIC / 'fonts' / (font + '-OFL.txt')).read_text() for font in ['figtree', 'fraunces'])
    html = html.replace('</body>', '<script type="text/plain" id="font-licenses">' + licenses.replace('</script', '<\\/script') + '</script>\n</body>')
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(html)
    return output


if __name__ == '__main__':
    print(build())
