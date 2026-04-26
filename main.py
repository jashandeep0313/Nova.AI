import os
import json
import base64
import uuid
from datetime import datetime
from io import BytesIO
from urllib.parse import quote
from dotenv import load_dotenv
from flask import Flask, render_template, request, jsonify, Response, stream_with_context
from flask_pymongo import PyMongo
from bson.objectid import ObjectId
import google.generativeai as genai
from PIL import Image

load_dotenv()

app = Flask(__name__)
app.config["SECRET_KEY"] = os.getenv("SECRET_KEY", "fallback-secret")
app.config["MONGO_URI"]  = os.getenv("MONGO_URI")

# Connect to MongoDB
try:
    mongo = PyMongo(app)
    print("[OK] MongoDB connected.")
except Exception as e:
    mongo = None
    print(f"[WARNING] MongoDB connection failed: {e}")

# Configure Gemini AI
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if GEMINI_API_KEY:
    genai.configure(api_key=GEMINI_API_KEY)
    # 2.5-flash
    model = genai.GenerativeModel('gemini-2.5-flash')
    print("[OK] Gemini AI configured.")
else:
    model = None

@app.route("/")
def home():
    return render_template("index.html")

#API: Get All Chat History
@app.route("/api/history", methods=["GET"])
def get_history():
    if not mongo:
        return jsonify([])
    try:
        chats = list(mongo.db.conversations.find({}, {"_id": 0}).sort("updated_at", -1))
        return jsonify(chats)
    except Exception as e:
        print(f"[ERROR] Fetching history: {e}")
        return jsonify([])

#API: Delete Chat
@app.route("/api/history/<session_id>", methods=["DELETE"])
def delete_chat(session_id):
    if mongo:
        mongo.db.conversations.delete_one({"session_id": session_id})
    return jsonify({"success": True})

#API: Rename Chat
@app.route("/api/history/<session_id>", methods=["PUT"])
def rename_chat(session_id):
    data = request.json
    new_title = data.get("title")
    if mongo and new_title:
        mongo.db.conversations.update_one({"session_id": session_id}, {"$set": {"title": new_title}})
    return jsonify({"success": True})

#Helper: Save to DB
def save_message_to_db(session_id, user_msg, ai_msg, image_url=None):
    if not mongo: return
    
    chat = mongo.db.conversations.find_one({"session_id": session_id})
    now = datetime.utcnow()
    
    new_msg_pair = {
        "user": user_msg,
        "ai": ai_msg,
        "image": image_url,
        "timestamp": now
    }
    
    if chat:
        mongo.db.conversations.update_one(
            {"session_id": session_id},
            {
                "$push": {"messages": new_msg_pair},
                "$set": {"updated_at": now}
            }
        )
    else:
        # Generate a short title based on the first message
        title = user_msg[:30] + "..." if len(user_msg) > 30 else user_msg
        if user_msg.lower().startswith("create an image of"):
            title = "Image Generation"
            
        mongo.db.conversations.insert_one({
            "session_id": session_id,
            "title": title,
            "created_at": now,
            "updated_at": now,
            "messages": [new_msg_pair]
        })

#API: Streaming Chat & Image Gen
@app.route("/api/chat", methods=["POST"])
def chat_stream():
    data = request.json
    session_id = data.get("session_id") or str(uuid.uuid4())
    question = data.get("question", "").strip()
    image_b64 = data.get("image_base64") #For vision uploads
    
    if not question and not image_b64:
        return jsonify({"error": "No input"}), 400

    #1.Image Generation Intercept (Fast & Free using Pollinations.ai)
    if question.lower().startswith("create an image of") or question.lower().startswith("/image "):
        prompt = question.replace("create an image of", "").replace("/image ", "").strip()
        encoded_prompt = quote(prompt)
        img_url = f"https://image.pollinations.ai/prompt/{encoded_prompt}?width=1024&height=1024&nologo=true"
        
        save_message_to_db(session_id, question, f"![Generated Image]({img_url})")
        
        return Response(f"data: {json.dumps({'type': 'image', 'url': img_url})}\n\n", mimetype='text/event-stream')

    #2.Prepare Gemini Input (Text + Optional Uploaded Image)
    contents = [question]
    if image_b64:
        try:
            header, encoded = image_b64.split(",", 1)
            img_data = base64.b64decode(encoded)
            img = Image.open(BytesIO(img_data))
            contents.append(img)
        except Exception as e:
            print(f"[ERROR] Image decode failed: {e}")

    #3.Retrieve History from DB
    formatted_history = []
    if mongo:
        chat = mongo.db.conversations.find_one({"session_id": session_id})
        if chat:
            for msg in chat["messages"][-10:]:
                if msg["user"]: formatted_history.append({"role": "user", "parts": [msg["user"]]})
                if msg["ai"]:   formatted_history.append({"role": "model", "parts": [msg["ai"]]})

    def generate_stream():
        if not model:
            yield f"data: {json.dumps({'chunk': 'I am currently offline. Please check your API key.'})}\n\n"
            return

        try:
            chat_session = model.start_chat(history=formatted_history)
            response = chat_session.send_message(contents, stream=True)
            
            full_response = ""
            for chunk in response:
                if chunk.text:
                    full_response += chunk.text
                    yield f"data: {json.dumps({'chunk': chunk.text})}\n\n"
            
            save_message_to_db(session_id, question, full_response, image_b64[:50] + "..." if image_b64 else None)
            
        except Exception as e:
            print(f"[ERROR] Streaming failed: {e}")
            err_msg = '\n\n**Error:** Communication with AI failed.'
            yield f"data: {json.dumps({'chunk': err_msg})}\n\n"
            
    return Response(stream_with_context(generate_stream()), mimetype='text/event-stream')

if __name__ == "__main__":
    app.run(debug=True)