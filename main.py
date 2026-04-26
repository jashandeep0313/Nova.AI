import os
import json
import uuid
from datetime import datetime
from urllib.parse import quote
from dotenv import load_dotenv
from flask import Flask, render_template, request, jsonify, Response, stream_with_context
from flask_pymongo import PyMongo
from bson.objectid import ObjectId
from groq import Groq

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

# Configure Groq AI
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
if GROQ_API_KEY:
    groq_client = Groq(api_key=GROQ_API_KEY)
    print("[OK] Groq AI configured.")
else:
    groq_client = None


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/user", methods=["GET"])
def get_user():
    device_id = request.args.get("device_id")
    if not mongo or not device_id:
        return jsonify({})
    
    user = mongo.db.users.find_one({"device_id": device_id}, {"_id": 0})
    return jsonify(user or {})


@app.route("/api/user", methods=["POST"])
def save_user():
    data = request.json
    device_id = data.get("device_id")
    name = data.get("name", "").strip()
    
    if not mongo or not device_id or not name:
        return jsonify({"error": "Missing data"}), 400
        
    mongo.db.users.update_one(
        {"device_id": device_id},
        {"$set": {"name": name, "updated_at": datetime.utcnow()}},
        upsert=True
    )
    return jsonify({"success": True})


@app.route("/api/history", methods=["GET"])
def get_history():
    device_id = request.args.get("device_id")
    if not mongo or not device_id:
        return jsonify([])
    try:
        chats = list(mongo.db.conversations.find({"device_id": device_id}, {"_id": 0}).sort("updated_at", -1))
        return jsonify(chats)
    except Exception as e:
        print(f"[ERROR] Fetching history: {e}")
        return jsonify([])


@app.route("/api/history/<session_id>", methods=["DELETE"])
def delete_chat(session_id):
    if mongo:
        mongo.db.conversations.delete_one({"session_id": session_id})
    return jsonify({"success": True})


@app.route("/api/history/<session_id>", methods=["PUT"])
def rename_chat(session_id):
    data = request.json
    new_title = data.get("title")
    if mongo and new_title:
        mongo.db.conversations.update_one({"session_id": session_id}, {"$set": {"title": new_title}})
    return jsonify({"success": True})


def save_message_to_db(session_id, device_id, user_msg, ai_msg, image_url=None):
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
        title = user_msg[:30] + "..." if len(user_msg) > 30 else user_msg
        if user_msg.lower().startswith("create an image of"):
            title = "Image Generation"

        mongo.db.conversations.insert_one({
            "session_id": session_id,
            "device_id": device_id,
            "title": title,
            "created_at": now,
            "updated_at": now,
            "messages": [new_msg_pair]
        })


@app.route("/api/chat", methods=["POST"])
def chat_stream():
    data = request.json
    session_id = data.get("session_id") or str(uuid.uuid4())
    device_id = data.get("device_id")
    question = data.get("question", "").strip()
    image_b64 = data.get("image_base64")

    if not question and not image_b64:
        return jsonify({"error": "No input"}), 400

    # Image Generation
    if question.lower().startswith("create an image of") or question.lower().startswith("/image "):
        prompt = question.replace("create an image of", "").replace("/image ", "").strip()
        encoded_prompt = quote(prompt)
        img_url = f"https://image.pollinations.ai/prompt/{encoded_prompt}?width=1024&height=1024&nologo=true"
        save_message_to_db(session_id, device_id, question, f"![Generated Image]({img_url})")
        return Response(f"data: {json.dumps({'type': 'image', 'url': img_url})}\n\n", mimetype='text/event-stream')

    # Handle Image parsing
    has_image = False
    img_data = None
    if image_b64:
        try:
            # We don't need Pillow parsing for Groq if we use the base64 URL directly
            header, encoded = image_b64.split(",", 1)
            img_data = image_b64
            has_image = True
        except Exception as e:
            print(f"[ERROR] Image decode failed: {e}")

    # Retrieve History from DB
    formatted_history = []
    if mongo:
        chat = mongo.db.conversations.find_one({"session_id": session_id})
        if chat:
            for msg in chat["messages"][-10:]:
                if msg["user"]: formatted_history.append({"role": "user", "content": msg["user"]})
                if msg["ai"]:   formatted_history.append({"role": "assistant", "content": msg["ai"]})

    # Add current question
    if has_image:
        formatted_history.append({
            "role": "user",
            "content": [
                {"type": "text", "text": question or "Describe this image."},
                {"type": "image_url", "image_url": {"url": img_data}}
            ]
        })
    else:
        formatted_history.append({"role": "user", "content": question})

    # Select Groq Model
    # Use vision model if there's an image, else use the fast versatile model
    selected_model = "llama-3.2-11b-vision-preview" if has_image else "llama-3.3-70b-versatile"

    def generate_stream():
        if not groq_client:
            offline_msg = 'I am currently offline. Please check your API key.'
            save_message_to_db(session_id, device_id, question, offline_msg)
            yield f"data: {json.dumps({'chunk': offline_msg})}\n\n"
            return
        try:
            response = groq_client.chat.completions.create(
                model=selected_model,
                messages=formatted_history,
                temperature=0.7,
                stream=True
            )
            full_response = ""
            for chunk in response:
                if chunk.choices[0].delta.content is not None:
                    text_chunk = chunk.choices[0].delta.content
                    full_response += text_chunk
                    yield f"data: {json.dumps({'chunk': text_chunk})}\n\n"
            save_message_to_db(session_id, device_id, question, full_response, image_b64[:50] + "..." if image_b64 else None)
        except Exception as e:
            print(f"[ERROR] Streaming failed: {e}")
            err_msg = f'Sorry, the AI encountered an error: {str(e)}'
            save_message_to_db(session_id, device_id, question, err_msg)
            yield f"data: {json.dumps({'chunk': err_msg})}\n\n"

    return Response(stream_with_context(generate_stream()), mimetype='text/event-stream')


if __name__ == "__main__":
    app.run(debug=True)