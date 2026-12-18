# CircleNet — Real-Time Communication & Collaboration Platform

CircleNet is a full-stack real-time communication and collaboration platform built with **React**, **Node.js**, **Express**, **MySQL**, **Socket.IO**, and **WebRTC**.

## Modules Implemented
- **Authentication & Security**: Registration, login, logout, password reset tokens, bcrypt password hashing, JWT authentication, protected routes, Helmet security headers, and rate limiting.
- **Dashboard**: Personalized overview with online friends, recent conversations, recent & upcoming meetings, notifications, and quick meeting creation.
- **Real-Time Messaging**: 1-to-1 and group chats, instant Socket.IO delivery, typing indicators, read receipts, message replies, editing, deletion, emoji picker, and file/image attachments.
- **Video Conferencing & Screen Sharing**: Multi-user WebRTC mesh video/audio meetings, mic/camera controls, `getDisplayMedia` screen sharing, participant list, and in-meeting chat.
- **Collaborative Whiteboard**: HTML5 Canvas drawing (pencil, eraser, line, rectangle, circle, text, colors, stroke size) with real-time Socket.IO synchronization, live remote cursors, PNG export, and MySQL persistence.
- **File Sharing**: Multer-powered uploads with MIME/extension validation, access permissions (`private`, `friends`, `public`, `conversation`), authenticated downloads, and deletion.
- **Social Networking**: Friends & friend requests, user search, profile cards & avatar uploads, activity feed with posts, images, likes, comments, post sharing, and real-time notifications.
- **Settings & Themes**: Dark and light theme switching, online status selector, notification preferences, and password updates.

## Setup & Running Locally

### 1. Configure MySQL
Ensure MySQL Server is running locally, then update `backend/.env` with your MySQL credentials:
```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=circlenet
```

Initialize the `circlenet` database and all 15 tables:
```bash
cd backend
npm run db:init
```

### 2. Start the Backend Server
```bash
cd backend
npm run dev
```
The API and Socket.IO server runs on `http://localhost:5000`.

### 3. Start the Frontend Development Server
```bash
cd frontend
npm run dev
```
Open `http://localhost:5173` in your browser.
