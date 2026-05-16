"""
Purble Pairs — Flask Backend
A premium neon memory matching game served locally.

Run:  python app.py
Then open:  http://127.0.0.1:5000
"""

from flask import Flask, render_template

app = Flask(__name__)


@app.route("/")
def index():
    """Serve the main game page."""
    return render_template("index.html")


if __name__ == "__main__":
    # debug=True gives auto-reload during development
    app.run(debug=True, port=5000)
