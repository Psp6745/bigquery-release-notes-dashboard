import xml.etree.ElementTree as ET
import requests
from bs4 import BeautifulSoup
import time
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Memory cache for release notes
CACHE = {
    'data': [],
    'last_updated': 0
}
CACHE_DURATION = 3600  # Cache duration: 1 hour (3600 seconds)

def fetch_and_parse_feed():
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    }
    response = requests.get(url, headers=headers)
    if response.status_code != 200:
        raise Exception(f"Failed to fetch feed: HTTP {response.status_code}")
        
    xml_data = response.content
    root = ET.fromstring(xml_data)
    
    # Atom XML Namespace
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    entries_list = []
    
    for entry in root.findall('atom:entry', ns):
        # Date string from <title> (e.g. "June 23, 2026")
        title_el = entry.find('atom:title', ns)
        title = title_el.text if title_el is not None else ""
        
        # ISO timestamp from <updated>
        updated_el = entry.find('atom:updated', ns)
        updated_str = updated_el.text if updated_el is not None else ""
        
        # Alternate link to original release notes page
        link_el = entry.find('atom:link[@rel="alternate"]', ns)
        if link_el is None:
            link_el = entry.find('atom:link', ns)
        link = link_el.attrib.get('href', '') if link_el is not None else ""
        
        # HTML Content
        content_el = entry.find('atom:content', ns)
        content_html = content_el.text if content_el is not None else ""
        
        # Parse HTML using BeautifulSoup
        soup = BeautifulSoup(content_html, 'html.parser')
        
        # Group release notes inside a single entry by <h3> tags (e.g., Feature, Deprecation)
        h3s = soup.find_all('h3')
        notes = []
        
        if not h3s:
            # If no <h3> exists, treat the entire content block as one update
            text_content = soup.get_text(separator=" ").strip()
            notes.append({
                'type': 'Update',
                'html': content_html,
                'text': text_content
            })
        else:
            for h3 in h3s:
                note_type = h3.get_text().strip()
                note_html_parts = []
                note_text_parts = []
                
                sibling = h3.next_sibling
                while sibling and sibling.name != 'h3':
                    if sibling.name:
                        note_html_parts.append(str(sibling))
                        note_text_parts.append(sibling.get_text().strip())
                    elif isinstance(sibling, str) and sibling.strip():
                        note_html_parts.append(sibling)
                        note_text_parts.append(sibling.strip())
                    sibling = sibling.next_sibling
                
                html_content = "".join(note_html_parts).strip()
                text_content = " ".join(note_text_parts).strip()
                
                notes.append({
                    'type': note_type,
                    'html': html_content,
                    'text': text_content
                })
                
        # Append parsed items to entries list
        for i, note in enumerate(notes):
            date_part = ""
            if updated_str:
                try:
                    date_part = updated_str[:10]
                except Exception:
                    date_part = updated_str
                    
            entries_list.append({
                'id': f"{updated_str}-{i}",
                'date_str': title,
                'date_iso': date_part,
                'type': note['type'],
                'html': note['html'],
                'text': note['text'],
                'link': link
            })
            
    return entries_list

def get_release_notes(force_refresh=False):
    global CACHE
    now = time.time()
    if force_refresh or not CACHE['data'] or (now - CACHE['last_updated'] > CACHE_DURATION):
        CACHE['data'] = fetch_and_parse_feed()
        CACHE['last_updated'] = now
    return CACHE['data']

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/notes')
def get_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    try:
        notes = get_release_notes(force_refresh=force_refresh)
        return jsonify({
            'success': True,
            'notes': notes,
            'last_updated': time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(CACHE['last_updated']))
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)
