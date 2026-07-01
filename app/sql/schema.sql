-- دستیار حقوقی هوشمند کارگر — اسکیمای پایگاه‌داده
-- Import this file via phpMyAdmin (or `mysql -u root -p < schema.sql`) on the target database.
-- Charset utf8mb4 is required for Persian text.

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- -----------------------------------------------------------------
-- sessions: one row per anonymous demo session (no login required)
-- -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
  id            CHAR(36)      NOT NULL PRIMARY KEY,
  display_name  VARCHAR(190)  NULL,
  created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------
-- cases: the worker's claim intake (built from chat answers and/or
-- the direct form). One active case per session for this demo.
-- -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cases (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  session_id     CHAR(36)      NOT NULL,
  step           INT UNSIGNED  NOT NULL DEFAULT 0,
  status         ENUM('in_progress','ready') NOT NULL DEFAULT 'in_progress',
  name           VARCHAR(190)  NULL,
  employer       VARCHAR(190)  NULL,
  years          INT UNSIGNED  NULL,
  salary         BIGINT UNSIGNED NULL,
  claims_json    TEXT          NULL,
  unpaid_months  INT UNSIGNED  NULL,
  contract       VARCHAR(40)   NULL,
  docs_json      TEXT          NULL,
  form_doc_type  VARCHAR(190)  NULL,
  form_name      VARCHAR(190)  NULL,
  form_employer  VARCHAR(190)  NULL,
  form_amount    VARCHAR(60)   NULL,
  form_notes     TEXT          NULL,
  created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_cases_session FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------
-- messages: chat transcript for a case. `text` for assistant rows is
-- AI-generated (AvalAI / gpt-5.5-nano) phrasing of a fixed question;
-- falls back to a hardcoded Persian string if the AI call fails.
-- -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS messages (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  case_id     INT UNSIGNED  NOT NULL,
  role        ENUM('assistant','user') NOT NULL,
  text        TEXT          NOT NULL,
  step_field  VARCHAR(40)   NULL,
  created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_messages_case FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------
-- documents: a generated دادخواست snapshot (deterministic — no AI)
-- -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS documents (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  case_id        INT UNSIGNED  NOT NULL,
  doc_type       VARCHAR(190)  NOT NULL,
  doc_name       VARCHAR(190)  NOT NULL,
  doc_employer   VARCHAR(190)  NOT NULL,
  total_amount   BIGINT        NOT NULL DEFAULT 0,
  items_json     TEXT          NOT NULL,
  articles_json  TEXT          NOT NULL,
  claims_list    VARCHAR(500)  NULL,
  narrative_kind ENUM('detailed','basic') NOT NULL DEFAULT 'basic',
  created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_documents_case FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------
-- support_messages: messages sent from the «پشتیبانی» page
-- -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS support_messages (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  session_id  CHAR(36)  NULL,
  message     TEXT      NOT NULL,
  created_at  DATETIME  NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------
-- reference data tables (FAQ, laws, document types, education topics)
-- -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS faq_categories (
  `key`       VARCHAR(40)   NOT NULL PRIMARY KEY,
  label       VARCHAR(190)  NOT NULL,
  sort_order  INT UNSIGNED  NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS faq_items (
  id            VARCHAR(40)   NOT NULL PRIMARY KEY,
  category_key  VARCHAR(40)   NOT NULL,
  question      VARCHAR(500)  NOT NULL,
  answer        TEXT          NOT NULL,
  sort_order    INT UNSIGNED  NOT NULL DEFAULT 0,
  CONSTRAINT fk_faq_items_cat FOREIGN KEY (category_key) REFERENCES faq_categories(`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS laws (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  article_no   VARCHAR(40)   NOT NULL,
  title        VARCHAR(190)  NOT NULL,
  description  TEXT          NOT NULL,
  sort_order   INT UNSIGNED  NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS doc_types (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title        VARCHAR(190)  NOT NULL,
  description  TEXT          NOT NULL,
  sort_order   INT UNSIGNED  NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS edu_topics (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title       VARCHAR(190)  NOT NULL,
  sort_order  INT UNSIGNED  NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- ===================================================================
-- Seed data — copied verbatim (content + ordering) from the design's
-- faqCats / faqData / lawsData / docTypesData / eduData arrays.
-- ===================================================================

INSERT INTO faq_categories (`key`, label, sort_order) VALUES
('all',       'همه',                                   0),
('pay',       'عدم پرداخت حقوق و مزایا',                1),
('fire',      'اخراج و فسخ قرارداد',                    2),
('hours',     'ساعت کار و اضافه‌کاری',                  3),
('insurance', 'بیمه و تأمین اجتماعی',                   4),
('leave',     'مرخصی و تعطیلات',                        5),
('product',   'راهنمای استفاده از دستیار',              6)
ON DUPLICATE KEY UPDATE label=VALUES(label), sort_order=VALUES(sort_order);

INSERT INTO faq_items (id, category_key, question, answer, sort_order) VALUES
('pay1', 'pay', 'در صورت عدم پرداخت حقوق چه اقدامی باید انجام دهم؟', 'طبق مادهٔ ۳۷ قانون کار، کارفرما موظف است مزد کارگر را در پایان هر ماه پرداخت کند. در صورت تأخیر یا عدم پرداخت، می‌توانید با مراجعه به ادارهٔ تعاون، کار و رفاه اجتماعی شکایت ثبت کرده و علاوه بر اصل مزد، خسارت تأخیر تأدیه را نیز مطالبه کنید.', 1),
('pay2', 'pay', 'عیدی و پاداش پایان سال چقدر است و آیا پرداخت آن واجب است؟', 'بر اساس قانون عیدی و پاداش کارگران مصوب ۱۳۷۰، کارفرما موظف است معادل حداقل دو ماه آخرین مزد کارگر (تا سقفی که هرساله تعیین می‌شود) را به‌عنوان عیدی پرداخت کند. عدم پرداخت آن تخلف از قانون کار و قابل پیگیری در ادارهٔ کار است.', 2),
('fire1', 'fire', 'آیا کارفرما می‌تواند بدون دلیل من را اخراج کند؟', 'خیر. مطابق مادهٔ ۲۷ قانون کار، فسخ قرارداد کار باید مبتنی بر دلیل موجه باشد و معمولاً منوط به تأیید شورای اسلامی کار یا مراجع حل اختلاف است. اخراج بدون رعایت تشریفات قانونی، قابل شکایت در هیأت تشخیص ادارهٔ کار است.', 1),
('fire2', 'fire', 'در صورت اخراج یا پایان قرارداد، حق سنوات به من تعلق می‌گیرد؟', 'بله. طبق مادهٔ ۲۴ قانون کار، در پایان کار به هر دلیل، کارفرما باید به ازای هر سال خدمت معادل یک ماه آخرین مزد را به‌عنوان سنوات (حق سابقه) پرداخت کند.', 2),
('hours1', 'hours', 'نحوهٔ محاسبهٔ اضافه‌کاری در قانون کار چگونه است؟', 'ساعت کار عادی کارگران حداکثر ۴۴ ساعت در هفته است. هر ساعت کاری بیش از این سقف، اضافه‌کاری محسوب می‌شود و طبق مادهٔ ۵۹ قانون کار باید با ۴۰٪ اضافه بر مزد هر ساعت کار عادی محاسبه و پرداخت شود.', 1),
('hours2', 'hours', 'آیا کارفرما می‌تواند بدون رضایتم من را وادار به اضافه‌کاری کند؟', 'انجام کار اضافی اصولاً منوط به موافقت کارگر است، مگر در موارد ضروری و استثنایی مشخص‌شده در قانون. در هر صورت، دستمزد ساعات اضافه‌کاری باید طبق مادهٔ ۵۹ به‌طور کامل پرداخت شود.', 2),
('ins1', 'insurance', 'اگر کارفرما حق بیمهٔ تأمین اجتماعی من را پرداخت نکرده باشد چه باید کنم؟', 'می‌توانید با مراجعه به شعبهٔ تأمین اجتماعی، سابقهٔ بیمه‌ای خود را استعلام کنید. کارفرما مسئول کسر و واریز حق بیمه است؛ حتی اگر آن را از حقوق شما کسر کرده و واریز نکرده باشد، می‌توانید شکایت ثبت کنید.', 1),
('ins2', 'insurance', 'بعد از اخراج یا پایان قرارداد، بیمهٔ بیکاری به من تعلق می‌گیرد؟', 'کارگرانی که به‌طور غیرارادی بیکار شده و حداقل سابقهٔ پرداخت بیمه را داشته باشند، می‌توانند ظرف مهلت قانونی به ادارهٔ کار مراجعه و برای دریافت مقرری بیمهٔ بیکاری از تأمین اجتماعی اقدام کنند.', 2),
('leave1', 'leave', 'هر سال چند روز مرخصی استحقاقی دارم؟', 'طبق مادهٔ ۶۴ قانون کار، مرخصی استحقاقی سالانهٔ کارگران با احتساب چهار روز جمعه، در مجموع یک ماه (حدود ۲۶ روز کاری) است که بخشی از آن قابل ذخیره‌شدن برای سال بعد است.', 1),
('leave2', 'leave', 'اگر هنگام ترک کار، مرخصی استفاده‌نشده داشته باشم چه می‌شود؟', 'مانده مرخصی استفاده‌نشده باید بر مبنای آخرین مزد شما محاسبه و به‌صورت نقدی در تصفیه‌حساب پایان کار پرداخت شود.', 2),
('prod1', 'product', 'آیا اطلاعاتی که وارد می‌کنم محرمانه باقی می‌ماند؟', 'بله. اطلاعات شما صرفاً برای تحلیل پرونده و تولید سند استفاده می‌شود و با اشخاص ثالث به اشتراک گذاشته نمی‌شود.', 1),
('prod2', 'product', 'سند تولید شده توسط دستیار چه اعتباری دارد؟', 'سند تولید‌شده یک پیش‌نویس حقوقی بر پایهٔ اطلاعات شماست. پیش از ثبت رسمی در ادارهٔ کار، بهتر است آن را با یک کارشناس یا وکیل بررسی کنید؛ این خدمت جایگزین مشاورهٔ حقوقی تخصصی نیست.', 2)
ON DUPLICATE KEY UPDATE question=VALUES(question), answer=VALUES(answer), sort_order=VALUES(sort_order);

INSERT INTO laws (article_no, title, description, sort_order) VALUES
('مادهٔ ۲۴',  'سنوات و مزایای پایان کار', 'به ازای هر سال خدمت، یک ماه آخرین مزد به‌عنوان سنوات.', 1),
('مادهٔ ۲۷',  'فسخ قرارداد کار',          'اخراج باید با دلیل موجه و رعایت تشریفات قانونی باشد.', 2),
('مادهٔ ۳۷',  'موعد پرداخت مزد',          'مزد باید در پایان هر ماه پرداخت شود.', 3),
('مادهٔ ۵۹',  'اضافه‌کاری',               'حداکثر ۴۴ ساعت کار عادی در هفته؛ مازاد آن با ۴۰٪ اضافه.', 4),
('مادهٔ ۶۴',  'مرخصی استحقاقی',           'یک ماه مرخصی سالانه با احتساب چهار جمعه.', 5),
('مادهٔ ۱۵۷', 'هیأت تشخیص',               'مرجع رسیدگی به اختلافات کارگر و کارفرما.', 6);

INSERT INTO doc_types (title, description, sort_order) VALUES
('دادخواست مطالبهٔ حقوق',     'برای مطالبهٔ حقوق، سنوات، عیدی و سایر مزایای پرداخت‌نشده', 1),
('اعتراض به اخراج',            'برای اعتراض به اخراج غیرقانونی و درخواست بازگشت به کار یا غرامت', 2),
('شکایت‌نامهٔ تأمین اجتماعی', 'برای پیگیری کسری بیمه یا عدم واریز حق بیمه توسط کارفرما', 3),
('اظهارنامهٔ مطالباتی',        'برای اخطار رسمی به کارفرما پیش از طرح شکایت در ادارهٔ کار', 4);

INSERT INTO edu_topics (title, sort_order) VALUES
('حقوق پایه کارگر در قانون کار', 1),
('نحوهٔ تنظیم و خواندن قرارداد کار', 2),
('مراحل ثبت شکایت در ادارهٔ کار', 3),
('حقوق زنان کارگر و مرخصی زایمان', 4);
