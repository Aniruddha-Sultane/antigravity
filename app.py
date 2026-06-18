import time
import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
import re
import hashlib
import copy
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Caching system to prevent rate-limiting and improve load speeds
CACHE_DURATION_SEC = 300  # 5 minutes
cache = {
    "data": None,
    "last_fetched": 0
}

def fetch_and_parse_feed(force=False):
    now = time.time()
    if not force and cache["data"] and (now - cache["last_fetched"] < CACHE_DURATION_SEC):
        return cache["data"], "cache"
        
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    try:
        response = requests.get(url, timeout=15)
        response.raise_for_status()
        
        # Parse Atom Feed XML
        root = ET.fromstring(response.content)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        entries = root.findall('atom:entry', ns)
        
        updates = []
        for entry in entries:
            entry_title = entry.find('atom:title', ns)
            entry_title_text = entry_title.text if entry_title is not None else "Unknown Date"
            
            entry_updated = entry.find('atom:updated', ns)
            entry_updated_text = entry_updated.text if entry_updated is not None else ""
            
            entry_link = entry.find('atom:link', ns)
            entry_link_href = entry_link.attrib.get('href', 'https://cloud.google.com/bigquery/docs/release-notes') if entry_link is not None else 'https://cloud.google.com/bigquery/docs/release-notes'
            
            content_el = entry.find('atom:content', ns)
            content_html = content_el.text if content_el is not None else ""
            
            # Parse HTML elements from content using BeautifulSoup
            soup = BeautifulSoup(content_html, 'html.parser')
            
            current_category = "General"
            current_elements = []
            sections = []
            
            for child in soup.contents:
                if child.name == 'h3':
                    if current_elements:
                        sections.append({
                            "category": current_category,
                            "elements": current_elements
                        })
                        current_elements = []
                    current_category = child.get_text().strip()
                elif child.name is not None:
                    current_elements.append(child)
                elif str(child).strip():
                    current_elements.append(child)
            
            if current_elements:
                sections.append({
                    "category": current_category,
                    "elements": current_elements
                })
                
            if not sections and content_html.strip():
                sections.append({
                    "category": "General",
                    "elements": list(soup.contents)
                })
                
            for idx, section in enumerate(sections):
                category = section["category"]
                if category.lower() == 'deprecated':
                    continue
                
                # Rebuild section HTML to exclude heading and hold clean child tags
                section_soup = BeautifulSoup("", "html.parser")
                for el in section["elements"]:
                    section_soup.append(copy.copy(el))
                
                section_html = str(section_soup).strip()
                section_text = section_soup.get_text().strip()
                
                # Remove redundant newlines and format text cleanly for tweeting
                clean_text = re.sub(r'\s+', ' ', section_text).strip()
                
                # Unique ID for UI selection & caching purposes
                raw_id_str = f"{entry_title_text}_{category}_{idx}_{clean_text[:50]}"
                update_id = hashlib.md5(raw_id_str.encode('utf-8')).hexdigest()
                
                # Anchor structure to link back to the exact section
                formatted_anchor = entry_title_text.replace(' ', '_').replace(',', '')
                detail_link = f"https://cloud.google.com/bigquery/docs/release-notes#{formatted_anchor}"
                
                updates.append({
                    "id": update_id,
                    "date": entry_title_text,
                    "updated_raw": entry_updated_text,
                    "link": detail_link,
                    "category": category,
                    "html": section_html,
                    "text": clean_text
                })
                
        cache["data"] = updates
        cache["last_fetched"] = now
        return updates, "live"
    except Exception as e:
        # Fallback to cache if request fails
        if cache["data"]:
            return cache["data"], "fallback_cache"
        raise e

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/notes')
def get_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    try:
        notes, source = fetch_and_parse_feed(force=force_refresh)
        return jsonify({
            "success": True,
            "source": source,
            "last_updated": cache["last_fetched"],
            "notes": notes
        })
    except Exception as e:
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)
