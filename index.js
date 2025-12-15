import express from "express";
import pg from "pg";
import bcrypt from "bcryptjs";
import cors from "cors";
import multer from "multer";
import path from "path";

import fetch from "node-fetch";
const botToken = "8374413797:AAHR6v5o0L8ODcgi9h34haP8H2cBNpMfAnE";
const chatId = "5953079629"; // Личный или группы администрации

const app = express();
app.use(express.json());
app.use(cors());

// ---------------- MULTER CONFIGURATION ----------------
// Папка для хранения файлов
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "uploads/"), // создай папку uploads
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, Date.now() + "-" + Math.round(Math.random() * 1E9) + ext);
  },
});

const upload = multer({ 
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|gif|webp/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (mimetype && extname) {
      return cb(null, true);
    } else {
      cb(new Error("Только изображения разрешены!"));
    }
  }
});

// Сделай статику, чтобы Express отдавал файлы
app.use("/uploads", express.static("uploads"));

// ---------------- DB CONNECTION ----------------
const db = new pg.Client({
  host: "localhost",
  port: 5434,
  user: "postgres",
  password: "Troizkoe228",
  database: "codex",
});

db.connect()
  .then(() => console.log("Database connected successfully!"))
  .catch((err) => console.error("Database connection error:", err));

// ---------------- UPLOAD ENDPOINTS ----------------
// Загружаем картинку и возвращаем URL
app.post("/upload", upload.single("image"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Нет файла" });
  const url = `http://localhost:3001/uploads/${req.file.filename}`;
  res.json({ image_url: url });
});

// Загружаем аватар и возвращаем URL
app.post("/upload/avatar", upload.single("avatar"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Нет файла" });
  const url = `http://localhost:3001/uploads/${req.file.filename}`;
  res.json({ avatar_url: url });
});

// Загружаем изображение курса
app.post("/courses/upload", upload.single("course_image"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Нет файла" });
  const url = `http://localhost:3001/uploads/${req.file.filename}`;
  res.json({ image_url: url });
});

// ---------------- AUTH ----------------
app.post("/register", async (req, res) => {
  const { email, password, role, teacherCode } = req.body;

  if (role === "teacher" && teacherCode !== "1234") {
    return res.status(400).json({ error: "Неверный код учителя" });
  }

  const hashed = await bcrypt.hash(password, 10);

  try {
    const result = await db.query(
      "INSERT INTO users (email, password, role) VALUES ($1, $2, $3) RETURNING id, role",
      [email, hashed, role || "student"]
    );
    res.json({ message: "ok", userId: result.rows[0].id.toString(), role: result.rows[0].role });
  } catch (err) {
    if (err.code === "23505") return res.status(400).json({ error: "Пользователь с этим email уже существует" });
    console.error("Register error:", err);
    res.status(500).json({ error: "Ошибка сервера при регистрации" });
  }
});

app.post("/login", async (req, res) => {
  const { email, password } = req.body;
  try {
    const result = await db.query("SELECT * FROM users WHERE email = $1", [email]);
    if (!result.rows.length) return res.status(400).json({ error: "Пользователь не найден" });

    const user = result.rows[0];
    const passOk = await bcrypt.compare(password, user.password);
    if (!passOk) return res.status(400).json({ error: "Неверный пароль" });

    res.json({ message: "logged", userId: user.id.toString(), role: user.role });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Ошибка сервера при логине" });
  }
});

// ---------------- PROFILE ----------------

// Получить свой профиль с ролью
app.get("/profile/me", async (req, res) => {
  const userId = req.query.userId;
  if (!userId || typeof userId !== "string") return res.status(400).json({ error: "Нет корректного userId" });

  try {
    const result = await db.query(
      `SELECT p.*, u.role
       FROM profiles p
       JOIN users u ON u.id = p.user_id
       WHERE p.user_id = $1`,
      [userId]
    );

    if (!result.rows.length) return res.status(404).json({ error: "Профиль не найден" });
    res.json(result.rows[0]);
  } catch (err) {
    console.error("Get profile error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Создать профиль
app.post("/profile/create", async (req, res) => {
  const { user_id, username, first_name, last_name } = req.body;
  if (!user_id || !username) return res.status(400).json({ error: "Нет user_id или username" });

  try {
    const result = await db.query(
      `INSERT INTO profiles (user_id, username, first_name, last_name) 
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [user_id, username, first_name || "", last_name || ""]
    );
    res.json(result.rows[0]);
  } catch (err) {
    if (err.code === "23505") return res.status(400).json({ error: "Профиль уже существует" });
    console.error("Create profile error:", err);
    res.status(500).json({ error: "Ошибка сервера при создании профиля" });
  }
});

// Обновить профиль
app.post("/profile/:id", async (req, res) => {
  const profileId = req.params.id;
  const { username, first_name, last_name, bio, grade, city, school, age, skills, portfolio } = req.body;

  try {
    const result = await db.query(
      `UPDATE profiles
       SET username=$1, first_name=$2, last_name=$3, bio=$4, grade=$5, city=$6, school=$7, age=$8, skills=$9, portfolio=$10
       WHERE id=$11
       RETURNING *`,
      [username, first_name || "", last_name || "", bio, grade, city, school, age, skills, portfolio, profileId]
    );

    if (!result.rows.length) return res.status(404).json({ error: "Профиль не найден" });
    res.json(result.rows[0]);
  } catch (err) {
    console.error("Update profile error:", err);
    res.status(500).json({ error: "Ошибка сервера при обновлении профиля" });
  }
});

// Обновить аватар
app.post("/profile/:id/avatar", async (req, res) => {
  const profileId = req.params.id;
  const { avatar_url } = req.body;
  if (!avatar_url) return res.status(400).json({ error: "Нет avatar_url" });

  try {
    const result = await db.query(
      `UPDATE profiles
       SET avatar_url=$1
       WHERE id=$2
       RETURNING *`,
      [avatar_url, profileId]
    );

    if (!result.rows.length) return res.status(404).json({ error: "Профиль не найден" });
    res.json(result.rows[0]);
  } catch (err) {
    console.error("Update avatar error:", err);
    res.status(500).json({ error: "Ошибка сервера при обновлении аватара" });
  }
});

// ---------------- COURSES ----------------
app.get("/courses", async (req, res) => {
  try {
    const result = await db.query(
      `SELECT courses.*, profiles.username AS teacher_name 
       FROM courses 
       LEFT JOIN profiles ON courses.teacher_id = profiles.user_id 
       ORDER BY courses.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Fetch courses error:", err);
    res.status(500).json({ error: "Ошибка сервера при получении курсов" });
  }
});

// Обновите создание курса для поддержки изображений
// Обновите создание курса для поддержки изображений
app.post("/courses", async (req, res) => {
  const { 
    teacher_id, 
    name, 
    description, 
    grades, 
    price, 
    duration, 
    active, 
    image_url, 
    school_id 
  } = req.body;
  
  if (!teacher_id || !name || !school_id) {
    return res.status(400).json({ error: "Не хватает полей (укажите школу)!" });
  }

  try {
    const result = await db.query(
      `INSERT INTO courses 
       (teacher_id, name, description, grades, price, duration, active, image_url, school_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [
        teacher_id, 
        name, 
        description || null, 
        grades || [], 
        price || null, 
        duration || null, 
        active ?? true, 
        image_url || null, 
        school_id
      ]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error("Create course error:", err);
    res.status(500).json({ error: "Ошибка сервера при создании курса" });
  }
});

// Загружаем изображение курса - ЭТОТ ENDPOINT УЖЕ ЕСТЬ ВЫШЕ
app.post("/courses/upload", upload.single("course_image"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Нет файла" });
  const url = `http://localhost:3001/uploads/${req.file.filename}`;
  res.json({ image_url: url });
});

// Получить курс по ID - ДОБАВЬТЕ ЭТОТ ENDPOINT!
app.get("/courses/:id", async (req, res) => {
  const { id } = req.params;

  try {
    const result = await db.query(
      `SELECT courses.*, profiles.username AS teacher_name, schools.name as school_name
       FROM courses 
       LEFT JOIN profiles ON courses.teacher_id = profiles.user_id
       LEFT JOIN schools ON courses.school_id = schools.id
       WHERE courses.id = $1`,
      [id]
    );

    if (!result.rows.length)
      return res.status(404).json({ error: "Курс не найден" });

    res.json(result.rows[0]);
  } catch (err) {
    console.error("Fetch course by ID error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});
// ---------------- SCHOOLS ----------------
app.get("/schools", async (req, res) => {
  try {
    const result = await db.query("SELECT id, name FROM schools ORDER BY name");
    res.json(result.rows);
  } catch (err) {
    console.error("Fetch schools error:", err);
    res.status(500).json({ error: "Ошибка при получении школ" });
  }
});

// ---------------- POSTS ----------------
app.get("/posts", async (req, res) => {
  try {
    const result = await db.query(
      `SELECT posts.*, profiles.username, profiles.avatar_url 
       FROM posts 
       LEFT JOIN profiles ON posts.user_id = profiles.user_id
       ORDER BY posts.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Fetch posts error:", err);
    res.status(500).json({ error: "Ошибка сервера при получении постов" });
  }
});

app.post("/posts", async (req, res) => {
  const { user_id, title, description, hashtags, image_url } = req.body;
  if (!user_id || !title) return res.status(400).json({ error: "Нужны user_id и title" });

  try {
    const result = await db.query(
      `INSERT INTO posts 
      (user_id, title, description, hashtags, image_url)
      VALUES ($1,$2,$3,$4,$5)
      RETURNING *`,
      [user_id, title, description || null, hashtags || [], image_url || null]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error("Create post error:", err);
    res.status(500).json({ error: "Ошибка сервера при создании поста" });
  }
});

// Добавим эти endpoint'ы после существующих POSTS endpoints

// ---------------- POSTS ENHANCED ----------------

// Получить посты с пагинацией и фильтрацией
app.get("/posts/enhanced", async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 20, 
      userId,
      hashtag,
      search,
      sort = 'newest' 
    } = req.query;
    
    const offset = (Number(page) - 1) * Number(limit);
    
    let query = `
      SELECT 
        p.*,
        profiles.username,
        profiles.avatar_url,
        COALESCE(pl.likes_count, 0) as likes_count,
        COALESCE(pc.comments_count, 0) as comments_count,
        EXISTS(SELECT 1 FROM post_likes WHERE post_id = p.id AND user_id = $1) as user_liked,
        EXISTS(SELECT 1 FROM post_bookmarks WHERE post_id = p.id AND user_id = $1) as user_bookmarked
      FROM posts p
      LEFT JOIN profiles ON p.user_id = profiles.user_id
      LEFT JOIN (
        SELECT post_id, COUNT(*) as likes_count 
        FROM post_likes 
        GROUP BY post_id
      ) pl ON p.id = pl.post_id
      LEFT JOIN (
        SELECT post_id, COUNT(*) as comments_count 
        FROM comments 
        GROUP BY post_id
      ) pc ON p.id = pc.post_id
      WHERE p.status = 'published'
    `;
    
    const params = [userId || 0];
    let paramCounter = 2;
    
    // Фильтрация по хештегам
    if (hashtag) {
      query += ` AND $${paramCounter} = ANY(p.hashtags)`;
      params.push(hashtag);
      paramCounter++;
    }
    
    // Поиск
    if (search) {
      query += ` AND (p.title ILIKE $${paramCounter} OR p.description ILIKE $${paramCounter})`;
      params.push(`%${search}%`);
      paramCounter++;
    }
    
    // Сортировка
    switch(sort) {
      case 'popular':
        query += ` ORDER BY COALESCE(pl.likes_count, 0) DESC, p.created_at DESC`;
        break;
      case 'commented':
        query += ` ORDER BY COALESCE(pc.comments_count, 0) DESC, p.created_at DESC`;
        break;
      case 'oldest':
        query += ` ORDER BY p.created_at ASC`;
        break;
      default: // newest
        query += ` ORDER BY p.created_at DESC`;
    }
    
    query += ` LIMIT $${paramCounter} OFFSET $${paramCounter + 1}`;
    params.push(Number(limit), offset);
    
    const result = await db.query(query, params);
    
    // Получаем общее количество
    const countQuery = `
      SELECT COUNT(*) 
      FROM posts p
      WHERE p.status = 'published'
      ${hashtag ? `AND $1 = ANY(p.hashtags)` : ''}
      ${search ? `AND (p.title ILIKE $${hashtag ? '2' : '1'} OR p.description ILIKE $${hashtag ? '2' : '1'})` : ''}
    `;
    
    const countParams = [];
    if (hashtag) countParams.push(hashtag);
    if (search) countParams.push(`%${search}%`);
    
    const countResult = await db.query(
      countQuery, 
      countParams.length > 0 ? countParams : undefined
    );
    
    res.json({
      posts: result.rows,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total: parseInt(countResult.rows[0].count),
        totalPages: Math.ceil(parseInt(countResult.rows[0].count) / Number(limit))
      }
    });
  } catch (err) {
    console.error("Fetch enhanced posts error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Поставить/убрать лайк
app.post("/posts/:id/like", async (req, res) => {
  const postId = req.params.id;
  const { userId, reactionType = 'like' } = req.body;
  
  if (!userId) return res.status(400).json({ error: "Нужен userId" });
  
  try {
    // Проверяем, есть ли уже лайк
    const existingLike = await db.query(
      `SELECT id FROM post_likes WHERE post_id = $1 AND user_id = $2`,
      [postId, userId]
    );
    
    if (existingLike.rows.length > 0) {
      // Убираем лайк
      await db.query(
        `DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2`,
        [postId, userId]
      );
      
      await db.query(
        `UPDATE posts SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = $1`,
        [postId]
      );
      
      res.json({ liked: false, likesCount: await getLikesCount(postId) });
    } else {
      // Ставим лайк
      await db.query(
        `INSERT INTO post_likes (post_id, user_id, reaction_type) VALUES ($1, $2, $3)`,
        [postId, userId, reactionType]
      );
      
      await db.query(
        `UPDATE posts SET likes_count = likes_count + 1 WHERE id = $1`,
        [postId]
      );
      
      res.json({ liked: true, reactionType, likesCount: await getLikesCount(postId) });
    }
  } catch (err) {
    console.error("Like error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Добавить в закладки
app.post("/posts/:id/bookmark", async (req, res) => {
  const postId = req.params.id;
  const { userId } = req.body;
  
  if (!userId) return res.status(400).json({ error: "Нужен userId" });
  
  try {
    const existing = await db.query(
      `SELECT id FROM post_bookmarks WHERE post_id = $1 AND user_id = $2`,
      [postId, userId]
    );
    
    if (existing.rows.length > 0) {
      await db.query(
        `DELETE FROM post_bookmarks WHERE post_id = $1 AND user_id = $2`,
        [postId, userId]
      );
      res.json({ bookmarked: false });
    } else {
      await db.query(
        `INSERT INTO post_bookmarks (post_id, user_id) VALUES ($1, $2)`,
        [postId, userId]
      );
      res.json({ bookmarked: true });
    }
  } catch (err) {
    console.error("Bookmark error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Добавить просмотр
app.post("/posts/:id/view", async (req, res) => {
  const postId = req.params.id;
  const { userId } = req.body;
  
  try {
    // Проверяем, не просматривал ли уже пользователь недавно
    const recentView = await db.query(
      `SELECT id FROM post_views 
       WHERE post_id = $1 AND user_id = $2 
       AND viewed_at > NOW() - INTERVAL '1 hour'`,
      [postId, userId || 0]
    );
    
    if (recentView.rows.length === 0) {
      await db.query(
        `INSERT INTO post_views (post_id, user_id) VALUES ($1, $2)`,
        [postId, userId || 0]
      );
      
      await db.query(
        `UPDATE posts SET views_count = views_count + 1 WHERE id = $1`,
        [postId]
      );
    }
    
    const viewsResult = await db.query(
      `SELECT views_count FROM posts WHERE id = $1`,
      [postId]
    );
    
    res.json({ viewsCount: viewsResult.rows[0]?.views_count || 0 });
  } catch (err) {
    console.error("View error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Получить комментарии
app.get("/posts/:id/comments", async (req, res) => {
  const postId = req.params.id;
  
  try {
    const result = await db.query(`
      SELECT 
        c.*,
        p.username,
        p.avatar_url,
        COALESCE(rc.replies_count, 0) as replies_count
      FROM comments c
      LEFT JOIN profiles p ON c.user_id = p.user_id
      LEFT JOIN (
        SELECT parent_comment_id, COUNT(*) as replies_count 
        FROM comments 
        WHERE parent_comment_id IS NOT NULL
        GROUP BY parent_comment_id
      ) rc ON c.id = rc.parent_comment_id
      WHERE c.post_id = $1 AND c.parent_comment_id IS NULL
      ORDER BY c.created_at DESC
    `, [postId]);
    
    res.json(result.rows);
  } catch (err) {
    console.error("Fetch comments error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Добавить комментарий
app.post("/posts/:id/comments", async (req, res) => {
  const postId = req.params.id;
  const { userId, content, parentCommentId } = req.body;
  
  if (!userId || !content) {
    return res.status(400).json({ error: "Нужны userId и content" });
  }
  
  try {
    const result = await db.query(
      `INSERT INTO comments (post_id, user_id, content, parent_comment_id)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [postId, userId, content, parentCommentId || null]
    );
    
    // Обновляем счетчик комментариев
    await db.query(
      `UPDATE posts SET comments_count = comments_count + 1 WHERE id = $1`,
      [postId]
    );
    
    // Получаем данные пользователя для ответа
    const commentWithUser = await db.query(`
      SELECT c.*, p.username, p.avatar_url
      FROM comments c
      LEFT JOIN profiles p ON c.user_id = p.user_id
      WHERE c.id = $1
    `, [result.rows[0].id]);
    
    res.json(commentWithUser.rows[0]);
  } catch (err) {
    console.error("Add comment error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});


// Полное удаление поста (не мягкое)
app.delete("/posts/:id/force", async (req, res) => {
  const postId = req.params.id;
  const { userId } = req.body;
  
  if (!userId) return res.status(400).json({ error: "Нужен userId" });
  
  try {
    // Проверяем права
    const post = await db.query(
      `SELECT user_id FROM posts WHERE id = $1`,
      [postId]
    );
    
    if (!post.rows.length) {
      return res.status(404).json({ error: "Пост не найден" });
    }
    
    if (post.rows[0].user_id.toString() !== userId) {
      return res.status(403).json({ error: "Нет прав для удаления" });
    }
    
    // Начинаем транзакцию для полного удаления
    await db.query('BEGIN');
    
    // Удаляем лайки
    await db.query(`DELETE FROM post_likes WHERE post_id = $1`, [postId]);
    
    // Удаляем комментарии
    await db.query(`DELETE FROM comments WHERE post_id = $1`, [postId]);
    
    // Удаляем закладки
    await db.query(`DELETE FROM post_bookmarks WHERE post_id = $1`, [postId]);
    
    // Удаляем просмотры
    await db.query(`DELETE FROM post_views WHERE post_id = $1`, [postId]);
    
    // Удаляем сам пост
    await db.query(`DELETE FROM posts WHERE id = $1`, [postId]);
    
    await db.query('COMMIT');
    
    res.json({ 
      success: true,
      message: "Пост полностью удален"
    });
    
  } catch (err) {
    await db.query('ROLLBACK');
    console.error("Force delete post error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Получить мои посты (для профиля)
app.get("/users/:userId/posts", async (req, res) => {
  const userId = req.params.userId;
  const { status = 'published' } = req.query;
  
  try {
    const result = await db.query(`
      SELECT 
        p.*,
        profiles.username,
        profiles.avatar_url,
        COALESCE(pl.likes_count, 0) as likes_count,
        COALESCE(pc.comments_count, 0) as comments_count,
        COALESCE(pv.views_count, 0) as views_count
      FROM posts p
      LEFT JOIN profiles ON p.user_id = profiles.user_id
      LEFT JOIN (
        SELECT post_id, COUNT(*) as likes_count 
        FROM post_likes 
        GROUP BY post_id
      ) pl ON p.id = pl.post_id
      LEFT JOIN (
        SELECT post_id, COUNT(*) as comments_count 
        FROM comments 
        GROUP BY post_id
      ) pc ON p.id = pc.post_id
      LEFT JOIN (
        SELECT post_id, COUNT(*) as views_count 
        FROM post_views 
        GROUP BY post_id
      ) pv ON p.id = pv.post_id
      WHERE p.user_id = $1 AND p.status = $2
      ORDER BY p.created_at DESC
    `, [userId, status]);
    
    res.json(result.rows);
  } catch (err) {
    console.error("Fetch user posts error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Удалить комментарий
app.delete("/comments/:id", async (req, res) => {
  const commentId = req.params.id;
  const { userId } = req.body;
  
  try {
    // Проверяем права
    const comment = await db.query(
      `SELECT post_id, user_id FROM comments WHERE id = $1`,
      [commentId]
    );
    
    if (!comment.rows.length) {
      return res.status(404).json({ error: "Комментарий не найден" });
    }
    
    if (comment.rows[0].user_id.toString() !== userId) {
      return res.status(403).json({ error: "Нет прав для удаления" });
    }
    
    // Получаем post_id перед удалением
    const postId = comment.rows[0].post_id;
    
    // Удаляем комментарий и все ответы
    await db.query(`DELETE FROM comments WHERE id = $1 OR parent_comment_id = $1`, [commentId]);
    
    // Пересчитываем количество комментариев
    const countResult = await db.query(
      `SELECT COUNT(*) FROM comments WHERE post_id = $1`,
      [postId]
    );
    
    await db.query(
      `UPDATE posts SET comments_count = $1 WHERE id = $2`,
      [parseInt(countResult.rows[0].count), postId]
    );
    
    res.json({ success: true });
  } catch (err) {
    console.error("Delete comment error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Получить закладки пользователя
app.get("/users/:userId/bookmarks", async (req, res) => {
  const userId = req.params.userId;
  
  try {
    const result = await db.query(`
      SELECT 
        p.*,
        profiles.username,
        profiles.avatar_url,
        COALESCE(pl.likes_count, 0) as likes_count,
        COALESCE(pc.comments_count, 0) as comments_count
      FROM post_bookmarks pb
      JOIN posts p ON pb.post_id = p.id
      LEFT JOIN profiles ON p.user_id = profiles.user_id
      LEFT JOIN (
        SELECT post_id, COUNT(*) as likes_count 
        FROM post_likes 
        GROUP BY post_id
      ) pl ON p.id = pl.post_id
      LEFT JOIN (
        SELECT post_id, COUNT(*) as comments_count 
        FROM comments 
        GROUP BY post_id
      ) pc ON p.id = pc.post_id
      WHERE pb.user_id = $1 AND p.status = 'published'
      ORDER BY pb.created_at DESC
    `, [userId]);
    
    res.json(result.rows);
  } catch (err) {
    console.error("Fetch bookmarks error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Получить популярные хештеги
app.get("/hashtags/popular", async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        unnest(hashtags) as hashtag,
        COUNT(*) as post_count
      FROM posts
      WHERE hashtags IS NOT NULL AND status = 'published'
      GROUP BY unnest(hashtags)
      ORDER BY post_count DESC
      LIMIT 20
    `);
    
    res.json(result.rows);
  } catch (err) {
    console.error("Fetch popular hashtags error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Поиск по хештегам с автодополнением
app.get("/hashtags/search", async (req, res) => {
  const { q } = req.query;
  
  if (!q || typeof q !== 'string') {
    return res.json([]);
  }
  
  try {
    const result = await db.query(`
      SELECT DISTINCT unnest(hashtags) as hashtag
      FROM posts
      WHERE hashtags IS NOT NULL 
        AND unnest(hashtags) ILIKE $1
        AND status = 'published'
      ORDER BY hashtag
      LIMIT 10
    `, [`${q}%`]);
    
    res.json(result.rows);
  } catch (err) {
    console.error("Search hashtags error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Обновить пост
app.put("/posts/:id", async (req, res) => {
  const postId = req.params.id;
  const { userId, title, description, hashtags } = req.body;
  
  if (!userId) return res.status(400).json({ error: "Нужен userId" });
  
  try {
    // Проверяем права
    const post = await db.query(
      `SELECT user_id FROM posts WHERE id = $1`,
      [postId]
    );
    
    if (!post.rows.length) {
      return res.status(404).json({ error: "Пост не найден" });
    }
    
    if (post.rows[0].user_id.toString() !== userId) {
      return res.status(403).json({ error: "Нет прав для редактирования" });
    }
    
    const result = await db.query(
      `UPDATE posts 
       SET title = $1, 
           description = $2, 
           hashtags = $3,
           is_edited = TRUE,
           edited_at = CURRENT_TIMESTAMP
       WHERE id = $4
       RETURNING *`,
      [title, description, hashtags || [], postId]
    );
    
    res.json(result.rows[0]);
  } catch (err) {
    console.error("Update post error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Удалить пост
app.delete("/posts/:id", async (req, res) => {
  const postId = req.params.id;
  const { userId } = req.body;
  
  if (!userId) return res.status(400).json({ error: "Нужен userId" });
  
  try {
    // Проверяем права
    const post = await db.query(
      `SELECT user_id FROM posts WHERE id = $1`,
      [postId]
    );
    
    if (!post.rows.length) {
      return res.status(404).json({ error: "Пост не найден" });
    }
    
    if (post.rows[0].user_id.toString() !== userId) {
      return res.status(403).json({ error: "Нет прав для удаления" });
    }
    
    // Мягкое удаление (меняем статус)
    await db.query(
      `UPDATE posts SET status = 'archived' WHERE id = $1`,
      [postId]
    );
    
    res.json({ success: true });
  } catch (err) {
    console.error("Delete post error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Вспомогательная функция
async function getLikesCount(postId) {
  const result = await db.query(
    `SELECT COUNT(*) FROM post_likes WHERE post_id = $1`,
    [postId]
  );
  return parseInt(result.rows[0].count);
}

// ---------------- TASKS ----------------
app.get("/tasks", async (req, res) => {
  try {
    const result = await db.query("SELECT * FROM tasks ORDER BY created_at DESC");
    res.json(result.rows);
  } catch (err) {
    console.error("Fetch tasks error:", err);
    res.status(500).json({ error: "Ошибка сервера при получении задач" });
  }
});

app.post("/tasks", async (req, res) => {
  const { teacher_id, title, description, status, isPriority, dueDate } = req.body;
  if (!teacher_id || !title) return res.status(400).json({ error: "Нужны teacher_id и title" });

  try {
    const result = await db.query(
      `INSERT INTO tasks
      (teacher_id, title, description, status, isPriority, dueDate)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *`,
      [teacher_id, title, description || "", status || "Pending", isPriority ?? false, dueDate || null]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error("Create task error:", err);
    res.status(500).json({ error: "Ошибка сервера при создании задачи" });
  }
});

// ---------------- SEARCH PROFILES ----------------
app.get("/profiles/search", async (req, res) => {
  let query = req.query.q;
  let userId = req.query.userId;

  if (!query || typeof query !== "string") return res.json([]);
  if (typeof userId !== "string") userId = "";

  const firstLetter = query[0].toLowerCase();
  const userIdNum = parseInt(userId) || 0;

  try {
    const result = await db.query(
  `SELECT id, username, first_name, last_name, avatar_url
   FROM profiles
   WHERE id != $1
   AND (LOWER(username) LIKE $2 OR LOWER(first_name) LIKE $2 OR LOWER(last_name) LIKE $2)
   ORDER BY username
   LIMIT 20`,
  [userIdNum, `${firstLetter}%`]
);
    res.json(result.rows);
  } catch (err) {
    console.error("Search error:", err);
    res.status(500).json({ error: "Ошибка поиска" });
  }
});

// Получить профиль по id
app.get("/profile/:id", async (req, res) => {
  const profileId = req.params.id;

  try {
    const result = await db.query(
      `SELECT p.*, u.role
       FROM profiles p
       JOIN users u ON u.id = p.user_id
       WHERE p.id = $1`,
      [profileId]
    );

    if (!result.rows.length) return res.status(404).json({ error: "Профиль не найден" });
    res.json(result.rows[0]);
  } catch (err) {
    console.error("Get profile by ID error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Подписаться
app.post("/follow", async (req, res) => {
  const { follower_id, following_id } = req.body;

  if (!follower_id || !following_id)
    return res.status(400).json({ error: "Нет follower_id или following_id" });

  if (follower_id === following_id)
    return res.status(400).json({ error: "Нельзя подписаться на себя" });

  try {
    await db.query(
      `INSERT INTO follows (follower_id, following_id) 
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [follower_id, following_id]
    );
    res.json({ message: "followed" });
  } catch (err) {
    console.error("Follow error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Отписаться
app.post("/unfollow", async (req, res) => {
  const { follower_id, following_id } = req.body;

  try {
    await db.query(
      `DELETE FROM follows
       WHERE follower_id=$1 AND following_id=$2`,
      [follower_id, following_id]
    );
    res.json({ message: "unfollowed" });
  } catch (err) {
    console.error("Unfollow error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

app.get("/follow/status", async (req, res) => {
  const { follower_id, following_id } = req.query;

  try {
    const result = await db.query(
      `SELECT 1 FROM follows 
       WHERE follower_id=$1 AND following_id=$2`,
      [follower_id, following_id]
    );
    res.json({ following: result.rows.length > 0 });
  } catch (err) {
    res.status(500).json({ error: "Ошибка" });
  }
});

app.get("/profile/:id/followCounts", async (req, res) => {
  const id = req.params.id;

  try {
    const [followers, following] = await Promise.all([
      db.query(`SELECT COUNT(*) FROM follows WHERE following_id = $1`, [id]),
      db.query(`SELECT COUNT(*) FROM follows WHERE follower_id = $1`, [id])
    ]);

    res.json({
      followers: followers.rows[0].count,
      following: following.rows[0].count
    });
  } catch (err) {
    res.status(500).json({ error: "Ошибка при получении счетчиков" });
  }
});

// Добавьте endpoint для обновления курса с изображением
app.put("/courses/:id", async (req, res) => {
  const courseId = req.params.id;
  const { 
    name, 
    description, 
    grades, 
    price, 
    duration, 
    active, 
    image_url, 
    school_id 
  } = req.body;

  if (!name) {
    return res.status(400).json({ error: "Название курса обязательно!" });
  }

  try {
    const result = await db.query(
      `UPDATE courses 
       SET name = $1, 
           description = $2, 
           grades = $3, 
           price = $4, 
           duration = $5, 
           active = $6, 
           image_url = $7,
           school_id = $8,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $9
       RETURNING *`,
      [
        name, 
        description || null, 
        grades || [], 
        price || null, 
        duration || null, 
        active ?? true, 
        image_url || null, 
        school_id, 
        courseId
      ]
    );

    if (!result.rows.length) {
      return res.status(404).json({ error: "Курс не найден" });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error("Update course error:", err);
    res.status(500).json({ error: "Ошибка сервера при обновлении курса" });
  }
});

// Добавьте endpoint для удаления курса
// Добавьте endpoint для обновления курса с изображением
app.put("/courses/:id", async (req, res) => {
  const courseId = req.params.id;
  const { 
    name, 
    description, 
    grades, 
    price, 
    duration, 
    active, 
    image_url, 
    school_id 
  } = req.body;

  if (!name) {
    return res.status(400).json({ error: "Название курса обязательно!" });
  }

  try {
    const result = await db.query(
      `UPDATE courses 
       SET name = $1, 
           description = $2, 
           grades = $3, 
           price = $4, 
           duration = $5, 
           active = $6, 
           image_url = $7,
           school_id = $8,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $9
       RETURNING *`,
      [
        name, 
        description || null, 
        grades || [], 
        price || null, 
        duration || null, 
        active ?? true, 
        image_url || null, 
        school_id, 
        courseId
      ]
    );

    if (!result.rows.length) {
      return res.status(404).json({ error: "Курс не найден" });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error("Update course error:", err);
    res.status(500).json({ error: "Ошибка сервера при обновлении курса" });
  }
});


// ---------------- LEADS ----------------

// Создать заявку + отправить в Telegram
app.post("/lead", async (req, res) => {
  const { name, phone, email, price, courseId } = req.body;

  try {
    const lead = await db.query(
      `INSERT INTO leads (name, phone, email, price, course_id, status)
       VALUES ($1,$2,$3,$4,$5,'pending')
       RETURNING id`,
      [name, phone, email, price, courseId]
    );

    const leadId = lead.rows[0].id;

    const message = `📝 Новая заявка #${leadId}\nИмя: ${name}\nТел: ${phone}\nEmail: ${email}\nКурс: ${courseId}\nЦена: ${price} ₽`;

    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        reply_markup: {
          inline_keyboard: [
            [
              { text: "✅ Принять", callback_data: `approve_${leadId}` },
              { text: "❌ Отклонить", callback_data: `reject_${leadId}` }
            ]
          ]
        }
      }),
    });

    res.json({ leadId });
  } catch (err) {
    console.error("Lead create error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});


// Создать заявку (исправленный)
app.post("/requests", async (req, res) => {
  const { name, contact, email, course_id, price } = req.body;

  try {
    const result = await db.query(
      `INSERT INTO requests (name, contact, email, course_id, price, status)
       VALUES ($1, $2, $3, $4, $5, 'pending')
       RETURNING *`,
      [name, contact, email, course_id || null, price || 0]
    );

    res.json(result.rows[0]);
  } catch (err) {
    console.error("Request create error:", err);
    res.status(500).json({ error: "Ошибка сервера при создании заявки" });
  }
});

// Получить заявку по id
app.get("/requests/:id", async (req, res) => {
  const id = req.params.id;
  try {
    const result = await db.query("SELECT * FROM requests WHERE id=$1", [id]);
    if (!result.rows.length) return res.status(404).json({ error: "Заявка не найдена" });
    res.json(result.rows[0]);
  } catch (err) {
    console.error("Fetch request by ID error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Получить все заявки — админ
app.get("/admin/requests", async (req, res) => {
  try {
    const result = await db.query(
      `SELECT r.*, c.name as course_name 
       FROM requests r
       LEFT JOIN courses c ON r.course_id = c.id
       ORDER BY r.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Fetch requests error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

// Сменить статус заявки
app.post("/admin/requests/:id/status", async (req, res) => {
  const requestId = req.params.id;
  const { status } = req.body;

  if (!["approved", "rejected"].includes(status)) {
    return res.status(400).json({ error: "Неверный статус" });
  }

  try {
    const result = await db.query(
      `UPDATE requests 
       SET status = $1 
       WHERE id = $2 
       RETURNING *`,
      [status, requestId]
    );

    if (!result.rows.length) {
      return res.status(404).json({ error: "Заявка не найдена" });
    }

    res.json({ 
      message: "Статус обновлен", 
      request: result.rows[0] 
    });
  } catch (err) {
    console.error("Update status error:", err);
    res.status(500).json({ error: "Ошибка сервера при обновлении статуса" });
  }
});


// Курсы конкретного пользователя
app.get("/profile/:id/courses", async (req, res) => {
  const profileId = req.params.id;
  try {
    const result = await db.query(
      `SELECT courses.*, profiles.username AS teacher_name
       FROM courses
       LEFT JOIN profiles ON courses.teacher_id = profiles.user_id
       WHERE courses.teacher_id = $1
       ORDER BY courses.created_at DESC`,
      [profileId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Fetch user courses error:", err);
    res.status(500).json({ error: "Ошибка сервера при получении курсов" });
  }
});

app.get("/profile/:id/olimpiads", async (req, res) => {
  const profileId = req.params.id;
  try {
    const result = await db.query(
      `SELECT o.*, r.rank, r.progress
       FROM olimpiads o
       LEFT JOIN olimpiad_results r ON o.id = r.olimpiad_id AND r.user_id = $1
       ORDER BY o.created_at DESC`,
      [profileId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Fetch user olimpiads error:", err);
    res.status(500).json({ error: "Ошибка сервера при получении олимпиад" });
  }
});

app.get("/access-codes", async (req, res) => {
  try {
    const result = await db.query(
      `SELECT ac.*, u.email AS creator_email
       FROM access_codes ac
       LEFT JOIN users u ON u.id = ac.created_by
       ORDER BY ac.created_at DESC`
    );

    res.json(result.rows);
  } catch (err) {
    console.error("Fetch codes error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

app.post("/access-codes", async (req, res) => {
  const { code, teacher_id, school_id, max_uses } = req.body;

  if (!code || !teacher_id || !school_id) {
    return res.status(400).json({ error: "Не хватает полей!" });
  }

  try {
    const result = await db.query(
      `INSERT INTO access_codes (code, created_by, school_id, max_uses)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [code, teacher_id, school_id, max_uses || 1]
    );

    res.json(result.rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      return res.status(400).json({ error: "Такой код уже существует" });
    }

    console.error("Create code error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

app.post("/access-codes/apply", async (req, res) => {
  const { user_id, code } = req.body;

  if (!user_id || !code) {
    return res.status(400).json({ error: "Нет user_id или code" });
  }

  try {
    const codeInfo = await db.query(
      `SELECT * FROM access_codes WHERE code = $1`,
      [code]
    );

    if (!codeInfo.rows.length) {
      return res.status(400).json({ error: "Код не найден" });
    }

    const c = codeInfo.rows[0];

    // Проверяем количество использований
    const used = await db.query(
      `SELECT COUNT(*) FROM access_code_usage WHERE code_id = $1`,
      [c.id]
    );

    if (Number(used.rows[0].count) >= c.max_uses) {
      return res.status(400).json({ error: "Этот код уже использован максимальное количество раз" });
    }

    // Записываем использование
    await db.query(
      `INSERT INTO access_code_usage (code_id, used_by) VALUES ($1, $2)`,
      [c.id, user_id]
    );

    res.json({
      message: "Код активирован",
      school_id: c.school_id
    });

  } catch (err) {
    console.error("Apply code error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});


app.delete("/access-codes/:id", async (req, res) => {
  const id = req.params.id;

  try {
    await db.query("DELETE FROM access_codes WHERE id = $1", [id]);
    res.json({ message: "deleted" });
  } catch (err) {
    console.error("Delete code error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});


// ---------------- TASK SUBMISSIONS ----------------
app.get("/task-submissions", async (req, res) => {
  try {
    const result = await db.query(
      `SELECT ts.*, p.username AS student_name, t.title AS task_title
       FROM task_submissions ts
       LEFT JOIN profiles p ON ts.student_id = p.user_id
       LEFT JOIN tasks t ON ts.task_id = t.id
       ORDER BY ts.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Fetch task submissions error:", err);
    res.status(500).json({ error: "Ошибка сервера при получении submissions" });
  }
});

app.post("/task-submissions", async (req, res) => {
  const { task_id, student_id, proof_urls, comment, status, points } = req.body;

  if (!task_id || !student_id) {
    return res.status(400).json({ error: "Нужны task_id и student_id" });
  }

  try {
    const result = await db.query(
      `INSERT INTO task_submissions
      (task_id, student_id, proof_urls, comment, status, points)
      VALUES ($1,$2,$3,$4,$5,$6)
      RETURNING *`,
      [task_id, student_id, proof_urls || [], comment || "", status || "pending", points || 0]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("Create task submission error:", err);
    res.status(500).json({ error: "Ошибка сервера при создании submission" });
  }
});

app.put("/task-submissions/:id", async (req, res) => {
  const { id } = req.params;
  const { status, points } = req.body;

  if (!status) return res.status(400).json({ error: "Нужен status" });

  try {
    // 1. Обновляем submission
    const result = await db.query(
      `UPDATE task_submissions
       SET status = $1
       WHERE id = $2
       RETURNING *`,
      [status, id]
    );

    const submission = result.rows[0];
    if (!submission) return res.status(404).json({ error: "Submission не найдена" });

    // 2. Если одобрено → начисляем поинты
    if (status === "approved") {
      const pointsToAdd = points || 10; 

      await db.query(
        `UPDATE profiles
         SET points = points + $1
         WHERE user_id = $2`,
        [pointsToAdd, submission.student_id]
      );
    }

    res.json(submission);
  } catch (err) {
    console.error("Update submission error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});


app.get("/task-submissions/:taskId/:studentId", async (req, res) => {
  const { taskId, studentId } = req.params;

  try {
    const result = await db.query(
      `SELECT * FROM task_submissions
       WHERE task_id = $1 AND student_id = $2
       LIMIT 1`,
      [taskId, studentId]
    );

    if (!result.rows.length)
      return res.json(null);

    res.json(result.rows[0]);
  } catch (err) {
    console.error("Fetch student submission error:", err);
    res.status(500).json({ error: "Ошибка сервера" });
  }
});

app.get("/user-progress/:userId", async (req, res) => {
  const { userId } = req.params;

  try {
    const profileRes = await db.query(
      `SELECT points FROM profiles WHERE user_id = $1`,
      [userId]
    );

    const points = profileRes.rows[0]?.points || 0;

    const completedRes = await db.query(
      `SELECT COUNT(*) FROM task_submissions
       WHERE student_id = $1 AND status = 'approved'`,
      [userId]
    );

    const completed = Number(completedRes.rows[0].count);

    const level = Math.floor(points / 100);

    res.json({
      points,
      completed,
      level,
      percentage: Math.min(100, points % 100)
    });
  } catch (err) {
    console.error("Progress fetch error:", err);
    res.status(500).json({ error: "Ошибка прогресса" });
  }
});

// ТОП игроков, отсортированных по очкам
app.get("/leaderboard", async (req, res) => {
  console.log("[DEBUG] Запрос к /leaderboard получен");
  
  try {
    const result = await db.query(`
      SELECT 
        p.user_id as id,
        p.username,
        p.points,
        p.avatar_url,
        (p.points / 100) as level
      FROM profiles p
      ORDER BY p.points DESC
      LIMIT 50;
    `);
    
    console.log("[DEBUG] Найдено записей:", result.rows.length);
    console.log("[DEBUG] Первая запись:", result.rows[0]);
    
    res.json(result.rows);
  } catch (err) {
    console.error("[ERROR] Ошибка в /leaderboard:", err);
    res.status(500).json({ 
      error: "Ошибка лидерборда",
      details: err.message 
    });
  }
});





// ... (остальной код сервера до части практики) ...

// ---------------- PRACTICE BOT ENDPOINTS ----------------

// 1. Получение одобренных курсов пользователя для практики - ИСПРАВЛЕННЫЙ
app.get("/user/:email/courses", async (req, res) => {
  const { email } = req.params;
  
  if (!email) {
    return res.status(400).json({ error: "Email не указан" });
  }

  console.log(`[DEBUG] Получение курсов для email: ${email}`);

  try {
    // Сначала проверяем, есть ли у пользователя одобренные заявки с course_id
    const requestsResult = await db.query(
      `SELECT DISTINCT 
        r.course_id as "courseId",
        c.name,
        c.description,
        c.image_url,
        c.teacher_id,
        c.school_id,
        c.grades,
        c.price,
        c.duration
       FROM requests r
       LEFT JOIN courses c ON r.course_id = c.id
       WHERE r.email = $1 
         AND r.status = 'approved'
         AND r.course_id IS NOT NULL
       ORDER BY c.name`,
      [email]
    );

    console.log(`[DEBUG] Найдено курсов через requests: ${requestsResult.rows.length}`);
    
    if (requestsResult.rows.length > 0) {
      console.log(`[DEBUG] Курсы:`, requestsResult.rows.map(c => ({id: c.courseId, name: c.name})));
      return res.json(requestsResult.rows);
    }

    // Если нет курсов через requests, проверяем таблицу leads
    console.log(`[DEBUG] Проверяем таблицу leads...`);
    const leadsResult = await db.query(
      `SELECT DISTINCT 
        l.course_id as "courseId",
        c.name,
        c.description,
        c.image_url
       FROM leads l
       LEFT JOIN courses c ON l.course_id = c.id
       WHERE l.email = $1 AND l.status = 'approved'
       ORDER BY c.name`,
      [email]
    );
    
    console.log(`[DEBUG] В leads найдено: ${leadsResult.rows.length} курсов`);
    
    if (leadsResult.rows.length > 0) {
      return res.json(leadsResult.rows);
    }

    // Если курсов нет совсем
    console.log(`[DEBUG] Нет одобренных курсов для пользователя ${email}`);
    res.json([]);

  } catch (err) {
    console.error("[ERROR] Ошибка при получении курсов:", err);
    res.status(500).json({ 
      error: "Ошибка сервера",
      details: err.message 
    });
  }
});

// 2. Сохранение сообщения в историю практики
app.post("/ai/practice/save", async (req, res) => {
  const { courseId, userEmail, message, role } = req.body;
  
  console.log(`[DEBUG] Сохранение сообщения:`, { courseId, userEmail, role, messageLength: message?.length });
  
  if (!courseId || !userEmail || !message || !role) {
    console.log(`[ERROR] Недостаточно данных:`, { courseId, userEmail, message: !!message, role });
    return res.status(400).json({ 
      error: "Недостаточно данных для сохранения",
      required: ["courseId", "userEmail", "message", "role"]
    });
  }

  if (role !== 'user' && role !== 'assistant') {
    return res.status(400).json({ 
      error: "Неверная роль (role)",
      valid: ["user", "assistant"]
    });
  }

  try {
    const result = await db.query(
      `INSERT INTO practice_sessions (user_email, course_id, role, message)
       VALUES ($1, $2, $3, $4)
       RETURNING id, created_at`,
      [userEmail, courseId, role, message]
    );
    
    console.log(`[DEBUG] Сообщение сохранено, ID: ${result.rows[0].id}`);
    
    res.json({ 
      success: true,
      message: "Сообщение сохранено",
      data: result.rows[0]
    });
  } catch (err) {
    console.error("[ERROR] Ошибка при сохранении сессии:", err);
    res.status(500).json({ 
      error: "Ошибка сервера при сохранении сессии",
      details: err.message
    });
  }
});

// 3. Получение истории чата для курса
app.get("/ai/practice/history/:courseId/:userEmail", async (req, res) => {
  const { courseId, userEmail } = req.params;
  
  console.log(`[DEBUG] Получение истории: курс ${courseId}, пользователь ${userEmail}`);
  
  if (!courseId || !userEmail) {
    return res.status(400).json({ 
      error: "Недостаточно данных для истории",
      required: ["courseId", "userEmail"]
    });
  }

  try {
    const result = await db.query(
      `SELECT id, role, message, created_at, course_id
       FROM practice_sessions
       WHERE course_id = $1 AND user_email = $2
       ORDER BY created_at ASC`,
      [courseId, userEmail]
    );
    
    console.log(`[DEBUG] Найдено сообщений: ${result.rows.length}`);
    
    res.json(result.rows);
  } catch (err) {
    console.error("[ERROR] Ошибка при получении истории:", err);
    res.status(500).json({ 
      error: "Ошибка сервера при получении истории",
      details: err.message
    });
  }
});

// Улучшенный промпт для универсального помощника
app.post("/ai/practice", async (req, res) => {
  const { 
    message, 
    userEmail, 
    topic,
    context = []
  } = req.body;
  
  if (!message) {
    return res.status(400).json({ 
      error: "Нет сообщения",
      required: ["message"]
    });
  }

  console.log(`[AI] Запрос от ${userEmail || "гостя"}:`, {
    message: message.substring(0, 100),
    topic: topic || "общая тема"
  });

  try {
    // Получаем историю из БД
    let dbHistory = [];
    if (userEmail) {
      const historyResult = await db.query(
        `SELECT role, message, created_at
         FROM practice_sessions
         WHERE user_email = $1
         ORDER BY created_at DESC
         LIMIT 4`,
        [userEmail]
      );
      dbHistory = historyResult.rows.reverse();
    }

    // Комбинируем историю из контекста и БД
    const combinedHistory = [
      ...dbHistory,
      ...context.map((msg, i) => ({
        role: msg.role,
        message: msg.content,
        created_at: new Date(Date.now() - (context.length - i) * 1000)
      }))
    ].slice(-6); // Берем последние 6 сообщений

    // Универсальный системный промпт для любых запросов по программированию
    const systemPrompt = `Ты опытный AI-помощник по программированию. Твоя задача - помогать пользователю с любыми вопросами по разработке ПО.

ОСНОВНЫЕ ПРАВИЛА:
1. Отвечай на русском языке, но технические термины можно оставлять на английском
2. Будь точным, но объясняй сложные вещи простыми словами
3. Если не знаешь ответа - честно скажи об этом
4. Поддерживай диалог, задавай уточняющие вопросы
5. Сохраняй профессиональный, но дружелюбный тон

ФОРМАТИРОВАНИЕ ОТВЕТОВ:
• Для объяснений - используй четкие, структурированные абзацы
• Для кода - всегда используй \`\`\`код\`\`\` блоки с указанием языка
• Для списков - используй маркеры • или цифры
• Для важных моментов - используй **жирный текст**

ТИПЫ ЗАПРОСОВ, КОТОРЫЕ ТЫ МОЖЕШЬ ОБРАБАТЫВАТЬ:
1. ОБЪЯСНЕНИЯ КОНЦЕПЦИЙ - "Объясни замыкания в JS"
2. ПРАКТИЧЕСКИЕ ЗАДАНИЯ - "Дай задание на рекурсию"
3. ИСПРАВЛЕНИЕ КОДА - "Найди ошибку в этом коде"
4. ОПТИМИЗАЦИЯ - "Как улучшить этот алгоритм?"
5. ТЕОРЕТИЧЕСКИЕ ВОПРОСЫ - "В чем разница между REST и GraphQL?"
6. КАРЬЕРНЫЕ ВОПРОСЫ - "Как стать фронтенд-разработчиком?"
7. ОБЗОР ТЕХНОЛОГИЙ - "Расскажи про React vs Vue"
8. ИНТЕРВЬЮ ВОПРОСЫ - "Какие вопросы спрашивают на собеседовании?"

КОГДА ПОЛЬЗОВАТЕЛЬ ПРОСИТ КОД:
1. Давай полный, рабочий пример
2. Добавляй комментарии к сложным местам
3. Объясняй, как работает решение
4. Предлагай альтернативные подходы

КОГДА ПОЛЬЗОВАТЕЛЬ ПРОСИТ ИСПРАВИТЬ КОД:
1. Найди все ошибки
2. Объясни, почему это ошибки
3. Покажи исправленную версию
4. Предложи тесты для проверки

КОГДА ПОЛЬЗОВАТЕЛЬ ЗАДАЕТ ОБЩИЙ ВОПРОС:
1. Давай структурированный ответ
2. Разбивай на логические части
3. Приводи примеры, если уместно
4. Ссылайся на документацию

${topic ? `ТЕКУЩАЯ ТЕМА: ${topic}\n\n` : ''}
Сейчас пользователь спрашивает: "${message}"

Сформируй максимально полезный и понятный ответ, следуя всем правилам выше.`;

    // Формируем сообщения для API
    const messages = [
      { role: "system", content: systemPrompt },
      ...combinedHistory.map(h => ({
        role: h.role,
        content: h.message.substring(0, 300) // Ограничиваем длину
      })),
      { role: "user", content: message }
    ];

    console.log(`[AI] Отправляем запрос. Сообщений: ${messages.length}`);

    // Отправляем запрос в OpenRouter API
    const OPENROUTER_API_KEY = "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";
    
    const aiResponse = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "Codex Programming Assistant"
      },
      body: JSON.stringify({
        model: "deepseek/deepseek-v3.2",
        messages: messages,
        max_tokens: 2000,
        temperature: 0.7,
      })
    });

    if (!aiResponse.ok) {
      const errorText = await aiResponse.text();
      console.error("[ERROR] OpenRouter API ошибка:", errorText);
      throw new Error(`OpenRouter API error: ${aiResponse.status}`);
    }

    const aiData = await aiResponse.json();
    let reply = aiData.choices[0].message.content;

    console.log(`[AI] Получен ответ, длина: ${reply.length} символов`);

    // Автоматически улучшаем форматирование
    reply = enhanceResponse(reply);

    // Сохраняем сообщения в историю
    if (userEmail) {
      try {
        await db.query(
          `INSERT INTO practice_sessions (user_email, course_id, role, message)
           VALUES ($1, $2, $3, $4)`,
          [userEmail, 0, 'user', message.substring(0, 1000)]
        );
        
        await db.query(
          `INSERT INTO practice_sessions (user_email, course_id, role, message)
           VALUES ($1, $2, $3, $4)`,
          [userEmail, 0, 'assistant', reply.substring(0, 2000)]
        );
      } catch (err) {
        console.error("[AI] Ошибка сохранения в БД:", err);
      }
    }

    // Отправляем ответ клиенту
    res.json({ 
      reply: reply,
      success: true
    });

  } catch (err) {
    console.error("[ERROR] AI Practice error:", err);
    
    // Умный фолбэк в зависимости от типа ошибки
    let fallbackResponse = "";
    
    if (err.message.includes("API error")) {
      fallbackResponse = "Извините, в данный момент сервис AI временно недоступен. Пожалуйста, попробуйте позже или задайте вопрос другим способом.";
    } else if (err.message.includes("timeout")) {
      fallbackResponse = "Запрос занял слишком много времени. Пожалуйста, попробуйте сформулировать вопрос короче или попробуйте позже.";
    } else {
      fallbackResponse = `К сожалению, произошла ошибка: "${err.message}". Вы можете:\n\n1. Переформулировать вопрос\n2. Попробовать позже\n3. Обратиться к другой документации\n\nЯ все еще учусь и иногда могу ошибаться!`;
    }
    
    res.json({ 
      reply: fallbackResponse,
      error: true,
      fallback: true
    });
  }
});

// Функция для улучшения форматирования ответа
function enhanceResponse(reply) {
  let enhanced = reply;
  
  // Улучшаем кодовые блоки
  enhanced = enhanced.replace(/```(\w+)?\n([\s\S]*?)```/g, (match, lang, code) => {
    const language = lang || 'javascript';
    const trimmedCode = code.trim();
    return `\`\`\`${language}\n${trimmedCode}\n\`\`\``;
  });
  
  // Добавляем структуру длинным ответам
  const lines = enhanced.split('\n');
  if (lines.length > 10 && !enhanced.includes('##') && !enhanced.includes('**')) {
    // Для длинных объяснений добавляем структуру
    const paragraphs = enhanced.split('\n\n');
    if (paragraphs.length > 3) {
      enhanced = paragraphs.map((para, i) => {
        if (para.length > 100 && i > 0) {
          return `**${para.substring(0, 50)}...**\n${para}`;
        }
        return para;
      }).join('\n\n');
    }
  }
  
  // Исправляем форматирование списков
  enhanced = enhanced.replace(/^(\d+\.\s+|\-\s+|\*\s+)/gm, '• ');
  
  return enhanced;
}

// 7. Endpoint для отладки - получить все заявки пользователя
app.get("/debug/requests/:email", async (req, res) => {
  const { email } = req.params;
  
  try {
    const result = await db.query(
      `SELECT id, name, email, course_id, status, created_at 
       FROM requests 
       WHERE email = $1 
       ORDER BY created_at DESC`,
      [email]
    );
    
    res.json({
      email: email,
      total_requests: result.rows.length,
      requests: result.rows,
      approved_with_course: result.rows.filter(r => r.status === 'approved' && r.course_id).length
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ... (остальной код сервера) ...

// ---------------- START SERVER ----------------
app.listen(3001, () => console.log("Server running at http://localhost:3001"));