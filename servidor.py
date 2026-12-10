from http.server import HTTPServer, SimpleHTTPRequestHandler
import urllib.request
import urllib.parse

class MeuServidor(SimpleHTTPRequestHandler):
    def do_GET(self):
        # Rota que baixa o PDF da prefeitura sem bloqueio de CORS
        if self.path.startswith('/baixar-pdf?'):
            query = urllib.parse.urlparse(self.path).query
            params = urllib.parse.parse_qs(query)
            pdf_url = params.get('url', [''])[0]

            try:
                req = urllib.request.Request(pdf_url, headers={'User-Agent': 'Mozilla/5.0'})
                with urllib.request.urlopen(req) as resp:
                    dados = resp.read()
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/pdf')
                    self.end_headers()
                    self.wfile.write(dados)
            except Exception as e:
                self.send_response(500)
                self.end_headers()
                self.wfile.write(str(e).encode())
        else:
            # Serve o index.html e app.js normalmente
            super().do_GET()

print("Servidor rodando! Acesse no navegador: http://localhost:8000")
HTTPServer(('localhost', 8000), MeuServidor).serve_forever()