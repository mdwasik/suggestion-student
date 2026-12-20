const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ADMIN_UID = "admin_owner_001";
const STUDENT_UID = "student_rahim_01";
const OTHER_STUDENT_UID = "student_karim_02";

const [emulatorHost, emulatorPortStr] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085"
).split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

async function seedAdminAndStudents() {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const past = new Date(Date.now() - 10000);
    await db.collection("admins").doc(ADMIN_UID).set({});
    await db.collection("students").doc(STUDENT_UID).set({
      name: "রহিম উদ্দিন",
      username: "rahim01",
      active: true,
      deviceId: "",
      deviceModel: "",
      deviceType: "",
      createdAt: past,
    });
    await db.collection("students").doc(OTHER_STUDENT_UID).set({
      name: "করিম আহমেদ",
      username: "karim02",
      active: false,
      deviceId: "dev_other_999",
      deviceModel: "Samsung A14",
      deviceType: "mobile",
      deviceBoundAt: past,
      createdAt: past,
    });
  });
}

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

test("Unauthenticated users are denied all reads and writes across catalog and private collections", async () => {
  await seedAdminAndStudents();
  const unauthDb = testEnv.unauthenticatedContext().firestore();

  // Production zero-trust: catalog & AI knowledge require admin or active student auth
  await assertFails(unauthDb.collection("subjects").get());
  await assertFails(unauthDb.collection("folders").get());
  await assertFails(unauthDb.collection("files").get());
  await assertFails(unauthDb.collection("links").doc("main").get());
  await assertFails(unauthDb.collection("ai_settings").doc("global").get());
  await assertFails(unauthDb.collection("ai_knowledge_sources").get());
  await assertFails(unauthDb.collection("ai_source_instructions").get());
  await assertFails(unauthDb.collection("ai_pdf_documents").get());
  await assertFails(unauthDb.collection("ai_pdf_pages").get());
  await assertFails(unauthDb.collection("ai_questions").get());
  await assertFails(unauthDb.collection("ai_embeddings").get());

  // Strictly denied private/secret collections
  await assertFails(unauthDb.collection("students").doc(STUDENT_UID).get());
  await assertFails(unauthDb.collection("adminSecrets").doc(STUDENT_UID).get());
  await assertFails(unauthDb.collection("ai_api_keys").get());
  await assertFails(unauthDb.collection("ai_conversations").get());
  await assertFails(unauthDb.collection("ai_messages").get());

  // Strictly denied writes on catalog
  await assertFails(
    unauthDb.collection("subjects").doc("sub1").set({
      name: "গণিত",
      order: 1,
      fileCount: 0,
      createdAt: new Date(Date.now() - 1000),
    })
  );
});

test("admins collection: user can only get own marker doc and nobody can write", async () => {
  await seedAdminAndStudents();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
  const studentDb = testEnv.authenticatedContext(STUDENT_UID).firestore();

  await assertSucceeds(adminDb.collection("admins").doc(ADMIN_UID).get());
  await assertFails(studentDb.collection("admins").doc(ADMIN_UID).get());
  await assertFails(adminDb.collection("admins").get());
  await assertFails(studentDb.collection("admins").doc(STUDENT_UID).set({}));
  await assertFails(adminDb.collection("admins").doc("new_admin").set({}));
});

test("Admin CRUD for subjects, files, and links/main matches Kotlin payloads", async () => {
  await seedAdminAndStudents();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
  const now = new Date(Date.now() - 1000);

  // Create subject
  await assertSucceeds(
    adminDb.collection("subjects").doc("sub_math").set({
      name: "গণিত",
      order: 0,
      fileCount: 0,
      createdAt: now,
    })
  );

  // Reject ghost field / @DocumentId 'id' / future timestamp
  await assertFails(
    adminDb.collection("subjects").doc("sub_bad").set({
      id: "sub_bad",
      name: "পদার্থ",
      order: 1,
      fileCount: 0,
      createdAt: now,
    })
  );
  await assertFails(
    adminDb.collection("subjects").doc("sub_future").set({
      name: "রসায়ন",
      order: 1,
      fileCount: 0,
      createdAt: new Date(Date.now() + 60000),
    })
  );

  // Create file referencing existing subject
  await assertSucceeds(
    adminDb.collection("files").doc("file_1").set({
      subjectId: "sub_math",
      title: "গণিত পাঠ্যবই",
      driveFileId: "1AbCdEfGhIjKlMnOpQrStUvWxYz",
      driveUrl: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view",
      sizeBytes: 4200000,
      pages: 120,
      version: 1,
      order: 0,
      linkError: "",
      createdAt: now,
      updatedAt: now,
    })
  );

  // Reject orphan file whose subjectId does not exist
  await assertFails(
    adminDb.collection("files").doc("file_orphan").set({
      subjectId: "non_existent_subject",
      title: "অনাথ ফাইল",
      driveFileId: "1AbCdEfGhIjKlMnOpQrStUvWxYz",
      driveUrl: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view",
      sizeBytes: 1000,
      pages: 2,
      version: 1,
      order: 0,
      linkError: "",
      createdAt: now,
      updatedAt: now,
    })
  );

  // Update file preserving createdAt; reject createdAt mutation
  await assertSucceeds(
    adminDb.collection("files").doc("file_1").update({
      title: "গণিত পাঠ্যবই ২০২৭",
      updatedAt: new Date(Date.now() - 500),
    })
  );
  await assertFails(
    adminDb.collection("files").doc("file_1").update({
      createdAt: new Date(Date.now() - 500),
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Links/main allowed, links/other denied
  await assertSucceeds(
    adminDb.collection("links").doc("main").set({
      whatsapp: "https://chat.whatsapp.com/abc",
      telegram: "https://t.me/sajestion",
      shareUrl: "https://example.com/app",
      updatedAt: now,
    })
  );
  await assertFails(
    adminDb.collection("links").doc("other").set({
      whatsapp: "",
      telegram: "",
      shareUrl: "",
      updatedAt: now,
    })
  );

  // Delete file and subject
  await assertSucceeds(adminDb.collection("files").doc("file_1").delete());
  await assertSucceeds(adminDb.collection("subjects").doc("sub_math").delete());
});

test("Active student can read curriculum but cannot write; inactive student is blocked", async () => {
  await seedAdminAndStudents();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
  const activeDb = testEnv.authenticatedContext(STUDENT_UID).firestore();
  const inactiveDb = testEnv.authenticatedContext(OTHER_STUDENT_UID).firestore();
  const now = new Date(Date.now() - 1000);

  await assertSucceeds(
    adminDb.collection("subjects").doc("sub_bn").set({
      name: "বাংলা",
      order: 0,
      fileCount: 0,
      createdAt: now,
    })
  );
  await assertSucceeds(
    adminDb.collection("links").doc("main").set({
      whatsapp: "https://chat.whatsapp.com/test",
      telegram: "",
      shareUrl: "",
      updatedAt: now,
    })
  );

  // Active student can read
  await assertSucceeds(activeDb.collection("subjects").orderBy("order").get());
  await assertSucceeds(activeDb.collection("files").get());
  await assertSucceeds(activeDb.collection("links").doc("main").get());

  // Active student cannot write
  await assertFails(
    activeDb.collection("subjects").doc("sub_hack").set({
      name: "হ্যাক",
      order: 1,
      fileCount: 0,
      createdAt: now,
    })
  );

  // Inactive student cannot read or write catalog or read other student records
  await assertFails(inactiveDb.collection("subjects").get());
  await assertFails(inactiveDb.collection("files").get());
  await assertFails(inactiveDb.collection("links").doc("main").get());
  await assertFails(
    inactiveDb.collection("subjects").doc("sub_hack2").set({
      name: "হ্যাক",
      order: 2,
      fileCount: 0,
      createdAt: now,
    })
  );
  await assertFails(inactiveDb.collection("students").doc(STUDENT_UID).get());
});

test("Student device binding and adminSecrets isolation", async () => {
  await seedAdminAndStudents();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
  const studentDb = testEnv.authenticatedContext(STUDENT_UID).firestore();
  const now = new Date(Date.now() - 1000);

  // Admin creates new student + adminSecret
  await assertSucceeds(
    adminDb.collection("students").doc("student_new_03").set({
      name: "সুমাইয়া আক্তার",
      username: "sumaiya03",
      active: true,
      deviceId: "",
      deviceModel: "",
      deviceType: "",
      createdAt: now,
    })
  );
  await assertSucceeds(
    adminDb.collection("adminSecrets").doc("student_new_03").set({
      password: "PassWord23",
      updatedAt: now,
    })
  );

  // Student cannot read adminSecrets or list students
  await assertFails(studentDb.collection("adminSecrets").doc(STUDENT_UID).get());
  await assertFails(studentDb.collection("students").get());
  await assertFails(studentDb.collection("students").doc(OTHER_STUDENT_UID).get());

  // Student can bind empty deviceId once
  await assertSucceeds(
    studentDb.collection("students").doc(STUDENT_UID).update({
      deviceId: "android_id_111",
      deviceModel: "Samsung SM-A135F",
      deviceType: "mobile",
      deviceBoundAt: new Date(Date.now() - 500),
      lastSeen: new Date(Date.now() - 500),
    })
  );

  // Student cannot bind a DIFFERENT deviceId once bound
  await assertFails(
    studentDb.collection("students").doc(STUDENT_UID).update({
      deviceId: "android_id_222",
      lastSeen: new Date(Date.now() - 400),
    })
  );

  // Student cannot escalate active/name/username
  await assertFails(
    studentDb.collection("students").doc(STUDENT_UID).update({
      active: false,
      lastSeen: new Date(Date.now() - 400),
    })
  );

  // Admin can reset student device (deviceBoundAt: null)
  await assertSucceeds(
    adminDb.collection("students").doc(STUDENT_UID).update({
      deviceId: "",
      deviceModel: "",
      deviceType: "",
      deviceBoundAt: null,
    })
  );
});

test("subjectLinks and importantLinks rules enforce admin write and active-student read", async () => {
  await seedAdminAndStudents();
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
  const activeDb = testEnv.authenticatedContext(STUDENT_UID).firestore();
  const inactiveDb = testEnv.authenticatedContext(OTHER_STUDENT_UID).firestore();
  const now = new Date(Date.now() - 1000);

  await assertSucceeds(
    adminDb.collection("subjects").doc("sub_phy").set({
      name: "পদার্থবিজ্ঞান",
      order: 0,
      fileCount: 0,
      createdAt: now,
    })
  );

  // Admin can create valid subjectLink
  await assertSucceeds(
    adminDb.collection("subjectLinks").doc("slink_yt").set({
      subjectId: "sub_phy",
      title: "গতিবিদ্যার ক্লাস",
      url: "https://youtube.com/watch?v=abc123",
      linkType: "youtube",
      order: 0,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Reject orphan subjectId or invalid linkType
  await assertFails(
    adminDb.collection("subjectLinks").doc("slink_orphan").set({
      subjectId: "missing_sub",
      title: "অনাথ লিঙ্ক",
      url: "https://example.com",
      linkType: "web",
      order: 0,
      createdAt: now,
      updatedAt: now,
    })
  );
  await assertFails(
    adminDb.collection("subjectLinks").doc("slink_bad_type").set({
      subjectId: "sub_phy",
      title: "ভুল ধরন",
      url: "https://example.com",
      linkType: "tiktok",
      order: 0,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Admin can create & update global importantLinks
  await assertSucceeds(
    adminDb.collection("importantLinks").doc("ilink_fb").set({
      title: "ফেসবুক পেজ",
      subtitle: "লাইভ ক্লাস ও নোটিশ",
      url: "https://facebook.com/sajestion",
      linkType: "facebook",
      order: 0,
      createdAt: now,
      updatedAt: now,
    })
  );
  await assertSucceeds(
    adminDb.collection("importantLinks").doc("ilink_fb").update({
      title: "অফিশিয়াল ফেসবুক পেজ",
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Active student can read both collections
  await assertSucceeds(activeDb.collection("subjectLinks").orderBy("order").get());
  await assertSucceeds(activeDb.collection("importantLinks").orderBy("order").get());

  // Active student cannot write; unauth and inactive student cannot read
  await assertFails(
    activeDb.collection("importantLinks").doc("ilink_hack").set({
      title: "Hack",
      subtitle: "",
      url: "https://example.com",
      linkType: "web",
      order: 0,
      createdAt: now,
      updatedAt: now,
    })
  );
  // Unauthenticated and inactive students are denied read & delete on links
  await assertFails(unauthDb.collection("subjectLinks").get());
  await assertFails(unauthDb.collection("importantLinks").get());
  await assertFails(inactiveDb.collection("subjectLinks").get());
  await assertFails(inactiveDb.collection("importantLinks").get());
  await assertFails(unauthDb.collection("subjectLinks").doc("slink_yt").delete());
  await assertFails(inactiveDb.collection("importantLinks").doc("ilink_fb").delete());

  // Admin can delete both
  await assertSucceeds(adminDb.collection("subjectLinks").doc("slink_yt").delete());
  await assertSucceeds(adminDb.collection("importantLinks").doc("ilink_fb").delete());
});

test("Sohocor AI knowledge, settings, conversations, messages, and usage logs enforce zero-trust isolation", async () => {
  await seedAdminAndStudents();
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
  const activeDb = testEnv.authenticatedContext(STUDENT_UID).firestore();
  const inactiveDb = testEnv.authenticatedContext(OTHER_STUDENT_UID).firestore();
  const now = new Date(Date.now() - 1000);

  // Admin writes global AI settings; student cannot write
  await assertSucceeds(
    adminDb.collection("ai_settings").doc("global").set({
      enabled: true,
      provider: "firebase_ai_logic",
      primaryModel: "gemini-4-hydrogen",
      fallbackModel: "gemini-3.5-flash-lite",
      imageModel: "gemini-nano-banana-2.1",
      imageGenerationEnabled: true,
      temperature: 0.4,
      maxOutputTokens: 4096,
      dailyStudentLimit: 60,
      globalInstructions: "সর্বদা সহজ বাংলায় বন্ধুভাবাপন্নভাবে বোঝাও।",
      updatedAt: now,
    })
  );
  await assertFails(
    activeDb.collection("ai_settings").doc("global").update({ enabled: false, updatedAt: now })
  );
  await assertSucceeds(activeDb.collection("ai_settings").doc("global").get());
  await assertFails(inactiveDb.collection("ai_settings").doc("global").get());
  await assertFails(inactiveDb.collection("ai_settings").get());

  // Admin manages isolated knowledge sources & source instructions
  await assertSucceeds(
    adminDb.collection("ai_knowledge_sources").doc("src_phy_1").set({
      sourceName: "Physics Chapter 2 Guide",
      sourceType: "pdf_drive",
      url: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view",
      pdfCode: "PHY-2027-0001",
      subject: "Physics",
      className: "HSC",
      chapter: "Vector",
      priority: 10,
      active: true,
      processingStatus: "ready",
      processingError: "",
      crawlMultiplePages: false,
      videoCount: 0,
      pageCount: 25,
      questionCount: 5,
      chunkCount: 12,
      lastIndexedAt: now,
      createdAt: now,
      updatedAt: now,
    })
  );
  await assertSucceeds(
    adminDb.collection("ai_source_instructions").doc("src_phy_1").set({
      sourceId: "src_phy_1",
      customInstructions: "Explain CQ step by step.",
      updatedAt: now,
    })
  );
  await assertFails(
    activeDb.collection("ai_knowledge_sources").doc("src_hack").set({
      sourceName: "Hack",
      sourceType: "manual_note",
      url: "",
      pdfCode: "",
      subject: "Physics",
      className: "HSC",
      chapter: "",
      priority: 1,
      active: true,
      processingStatus: "ready",
      processingError: "",
      crawlMultiplePages: false,
      videoCount: 0,
      pageCount: 0,
      questionCount: 0,
      chunkCount: 0,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Admin indexes PDF doc, page, question, and embedding chunk
  await assertSucceeds(
    adminDb.collection("ai_pdf_documents").doc("doc_1").set({
      sourceId: "src_phy_1",
      pdfCode: "PHY-2027-0001",
      driveFileId: "1AbCdEfGhIjKlMnOpQrStUvWxYz",
      driveUrl: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view",
      title: "Physics Vector Guide",
      subject: "Physics",
      className: "HSC",
      chapter: "Vector",
      totalPages: 25,
      totalQuestions: 5,
      hasScannedPages: false,
      createdAt: now,
      updatedAt: now,
    })
  );
  await assertSucceeds(
    adminDb.collection("ai_pdf_pages").doc("page_25").set({
      sourceId: "src_phy_1",
      documentId: "doc_1",
      pdfCode: "PHY-2027-0001",
      pageNumber: 25,
      textContent: "৩ নম্বর সৃজনশীল প্রশ্ন: দুটি ভেক্টর P ও Q এর লব্ধি R...",
      equations: "R = \\sqrt{P^2 + Q^2 + 2PQ\\cos\\theta}",
      diagramDescriptions: "Vector parallelogram diagram",
      ocrUsed: false,
      updatedAt: now,
    })
  );
  await assertSucceeds(
    adminDb.collection("ai_questions").doc("q_25_3").set({
      sourceId: "src_phy_1",
      documentId: "doc_1",
      pdfCode: "PHY-2027-0001",
      pageNumber: 25,
      questionNumber: "3",
      questionType: "CQ",
      questionText: "দুটি ভেক্টর P=10N ও Q=6N ৬০ ডিগ্রি কোণে ক্রিয়া করলে লব্ধি নির্ণয় করো।",
      subQuestions: "গ) লব্ধির মান নির্ণয় করো।",
      answerOrHint: "R = 14 N",
      updatedAt: now,
    })
  );
  await assertSucceeds(
    adminDb.collection("ai_embeddings").doc("emb_1").set({
      sourceId: "src_phy_1",
      sourceType: "pdf_drive",
      sourceName: "Physics Chapter 2 Guide",
      pdfCode: "PHY-2027-0001",
      pageNumber: 25,
      questionNumber: "3",
      title: "PHY-2027-0001 Page 25 CQ 3",
      url: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view",
      subject: "Physics",
      className: "HSC",
      chapter: "Vector",
      chunkText: "লব্ধির মান নির্ণয় করো: P=10N, Q=6N, theta=60",
      keywords: ["phy-2027-0001", "vector", "cq", "3"],
      vector: [0.5, 0.5, 0.7],
      priority: 10,
      active: true,
      updatedAt: now,
    })
  );
  await assertSucceeds(activeDb.collection("ai_embeddings").get());
  await assertSucceeds(activeDb.collection("ai_pdf_pages").where("pdfCode", "==", "PHY-2027-0001").get());
  await assertSucceeds(activeDb.collection("ai_questions").where("pdfCode", "==", "PHY-2027-0001").get());
  await assertFails(unauthDb.collection("ai_embeddings").get());
  await assertFails(inactiveDb.collection("ai_embeddings").get());
  await assertFails(unauthDb.collection("ai_embeddings").doc("emb_1").delete());

  // Student-owned conversations and messages
  await assertSucceeds(
    activeDb.collection("ai_conversations").doc("conv_1").set({
      studentUid: STUDENT_UID,
      title: "ভেক্টর সমাধান",
      language: "bn",
      lastMessagePreview: "PHY-2027-0001...",
      messageCount: 2,
      createdAt: now,
      updatedAt: now,
    })
  );
  // Cannot create conversation under another student's UID
  await assertFails(
    activeDb.collection("ai_conversations").doc("conv_spoof").set({
      studentUid: OTHER_STUDENT_UID,
      title: "Spoof",
      language: "bn",
      lastMessagePreview: "",
      messageCount: 0,
      createdAt: now,
      updatedAt: now,
    })
  );
  await assertSucceeds(
    activeDb.collection("ai_conversations").where("studentUid", "==", STUDENT_UID).get()
  );

  // Student messages & usage logs
  await assertSucceeds(
    activeDb.collection("ai_messages").doc("msg_1").set({
      conversationId: "conv_1",
      studentUid: STUDENT_UID,
      role: "user",
      rawContent: "PHY-2027-0001 PDF-এর ২৫ নম্বর পৃষ্ঠার ৩ নম্বর CQ সমাধান করো।",
      citationsJson: "[]",
      modelUsed: "",
      hasAttachment: false,
      tokensEstimate: 24,
      createdAt: now,
    })
  );
  await assertSucceeds(
    activeDb.collection("ai_usage_logs").doc("log_1").set({
      studentUid: STUDENT_UID,
      conversationId: "conv_1",
      modelName: "gemini-4-hydrogen",
      promptChars: 55,
      responseChars: 420,
      tokensEstimate: 120,
      usedFallback: false,
      generatedImage: false,
      success: true,
      errorMessage: "",
      createdAt: now,
    })
  );
  await assertFails(
    activeDb.collection("ai_usage_logs").doc("log_1").update({ tokensEstimate: 0 })
  );
});

test("Sohocor AI multi-provider API key pool supports domain pools, direct_admin_apis, and read-only active student access", async () => {
  await seedAdminAndStudents();
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
  const activeDb = testEnv.authenticatedContext(STUDENT_UID).firestore();
  const inactiveDb = testEnv.authenticatedContext(OTHER_STUDENT_UID).firestore();
  const now = new Date(Date.now() - 1000);
  const future = new Date(Date.now() + 60000);

  // ai_settings with direct_admin_apis, hybrid routing, physicsModel & talkingModel succeeds for admin
  await assertSucceeds(
    adminDb.collection("ai_settings").doc("global").set({
      enabled: true,
      provider: "direct_admin_apis",
      primaryModel: "gemini-4-hydrogen",
      fallbackModel: "gemini-3.5-flash-lite",
      fastModel: "gemini-3.5-flash-lite",
      talkingModel: "llama-3.3-70b-versatile",
      physicsModel: "deepseek-reasoner",
      mathModel: "gemini-4-hydrogen",
      hybridRoutingEnabled: true,
      imageModel: "gemini-nano-banana-2.1",
      imageGenerationEnabled: true,
      temperature: 0.4,
      maxOutputTokens: 4096,
      dailyStudentLimit: 60,
      globalInstructions: "সহজ বাংলায় বোঝাও।",
      proxyBaseUrl: "",
      proxyFallbackToFirebase: false,
      imageProxyEnabled: false,
      updatedAt: now,
    })
  );

  // Non-HTTPS proxyBaseUrl must be rejected
  await assertFails(
    adminDb.collection("ai_settings").doc("global").update({
      proxyBaseUrl: "http://insecure.example.com",
      updatedAt: now,
    })
  );

  const validKeyDoc = {
    label: "Physics Specialist",
    vendorType: "openai_compatible",
    routePool: "physics",
    baseUrl: "https://openrouter.ai/api/v1",
    modelName: "openai/gpt-4o-mini",
    apiKey: "sk-or-test-secret-value-12345678",
    maskedKey: "sk-or••••5678",
    supportsVision: true,
    priority: 100,
    active: true,
    dailyQuota: 1000,
    usedToday: 0,
    usageDate: "2026-12-05",
    cooldownUntilEpochMs: 0,
    lastStatus: "ready",
    lastError: "",
    createdAt: now,
    updatedAt: now,
  };

  // Admin can create, get, list, update (preserving createdAt), and delete
  await assertSucceeds(adminDb.collection("ai_api_keys").doc("key_1").set(validKeyDoc));
  await assertSucceeds(
    adminDb.collection("ai_api_keys").doc("key_cf").set({
      ...validKeyDoc,
      label: "Cloudflare Workers AI",
      vendorType: "cloudflare_workers_ai",
      baseUrl: "https://api.cloudflare.com/client/v4/accounts/acc_123/ai/run",
      accountId: "acc_123",
      modelName: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      routePool: "programming",
    })
  );
  await assertSucceeds(
    adminDb.collection("ai_api_keys").doc("key_talk").set({
      ...validKeyDoc,
      label: "Fast Talking",
      routePool: "talking",
    })
  );
  await assertSucceeds(adminDb.collection("ai_api_keys").doc("key_1").get());
  await assertSucceeds(adminDb.collection("ai_api_keys").get());

  // CRITICAL: Students, inactive students, and unauth users CANNOT read, list, or write API keys!
  await assertFails(activeDb.collection("ai_api_keys").doc("key_1").get());
  await assertFails(activeDb.collection("ai_api_keys").get());
  await assertFails(activeDb.collection("ai_api_keys").doc("key_hack").set(validKeyDoc));
  await assertFails(activeDb.collection("ai_api_keys").doc("key_1").update({ active: false, updatedAt: now }));
  await assertFails(activeDb.collection("ai_api_keys").doc("key_1").delete());
  await assertFails(inactiveDb.collection("ai_api_keys").doc("key_1").get());
  await assertFails(inactiveDb.collection("ai_api_keys").get());
  await assertFails(unauthDb.collection("ai_api_keys").doc("key_1").get());
  await assertFails(unauthDb.collection("ai_api_keys").get());

  // Provider telemetry & student limits rules
  await assertSucceeds(adminDb.collection("ai_provider_stats").get());
  await assertFails(activeDb.collection("ai_provider_stats").get());
  await assertFails(adminDb.collection("ai_provider_stats").doc("key_1").set({ rpm: 1 }));
  await assertSucceeds(
    adminDb.collection("ai_student_limits").doc(STUDENT_UID).set({
      studentUid: STUDENT_UID,
      dailyLimit: 25,
      disabled: false,
      updatedAt: now,
    })
  );
  await assertSucceeds(activeDb.collection("ai_student_limits").doc(STUDENT_UID).get());
  await assertFails(activeDb.collection("ai_student_limits").doc(OTHER_STUDENT_UID).get());
  await assertFails(activeDb.collection("ai_student_limits").get());
  await assertFails(
    activeDb.collection("ai_student_limits").doc(STUDENT_UID).update({
      dailyLimit: 500,
      updatedAt: now,
    })
  );

  // Validation guards: non-HTTPS baseUrl, invalid vendorType, tampered future timestamp, immutable createdAt
  await assertFails(
    adminDb.collection("ai_api_keys").doc("key_http").set({
      ...validKeyDoc,
      baseUrl: "http://api.openai.com/v1",
    })
  );
  await assertFails(
    adminDb.collection("ai_api_keys").doc("key_vendor").set({
      ...validKeyDoc,
      vendorType: "unknown_vendor",
    })
  );
  await assertFails(
    adminDb.collection("ai_api_keys").doc("key_bad_pool").set({
      ...validKeyDoc,
      routePool: "invalid_pool",
    })
  );
  await assertFails(
    adminDb.collection("ai_api_keys").doc("key_future").set({
      ...validKeyDoc,
      updatedAt: future,
    })
  );
  await assertFails(
    adminDb.collection("ai_api_keys").doc("key_1").update({
      createdAt: new Date(Date.now() - 5000),
      updatedAt: now,
    })
  );
  await assertSucceeds(
    adminDb.collection("ai_api_keys").doc("key_1").update({
      priority: 90,
      cooldownUntilEpochMs: 0,
      lastStatus: "ready",
      lastError: "",
      updatedAt: now,
    })
  );
  await assertSucceeds(adminDb.collection("ai_student_limits").doc(STUDENT_UID).delete());
  await assertSucceeds(adminDb.collection("ai_api_keys").doc("key_1").delete());
  await assertSucceeds(adminDb.collection("ai_api_keys").doc("key_cf").delete());
  await assertSucceeds(adminDb.collection("ai_api_keys").doc("key_talk").delete());
});

test("Custom nested folders inside subjects, custom icon metadata, and folderId on files/links", async () => {
  await seedAdminAndStudents();
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
  const activeDb = testEnv.authenticatedContext(STUDENT_UID).firestore();
  const inactiveDb = testEnv.authenticatedContext(OTHER_STUDENT_UID).firestore();
  const now = new Date(Date.now() - 1000);

  await assertSucceeds(
    adminDb.collection("subjects").doc("sub_phy").set({
      name: "পদার্থবিজ্ঞান",
      order: 0,
      fileCount: 0,
      iconKey: "physics",
      iconColorHex: "#2563EB",
      customIconBase64: "iVBORw0KGgo=",
      createdAt: now,
    })
  );

  // Create root folder and nested child folder
  await assertSucceeds(
    adminDb.collection("folders").doc("fld_ch1").set({
      subjectId: "sub_phy",
      parentFolderId: "",
      name: "অধ্যায় ১: ভৌত রাশি",
      iconKey: "folder",
      iconColorHex: "#0369A1",
      customIconBase64: "",
      order: 0,
      createdAt: now,
      updatedAt: now,
    })
  );
  await assertSucceeds(
    adminDb.collection("folders").doc("fld_notes").set({
      subjectId: "sub_phy",
      parentFolderId: "fld_ch1",
      name: "সাজেশন নোট",
      iconKey: "notes",
      iconColorHex: "#047857",
      customIconBase64: "iVBORw0KGgoAAAANSUhEUg==",
      order: 1,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Reject orphan folder referencing non-existent subject
  await assertFails(
    adminDb.collection("folders").doc("fld_orphan").set({
      subjectId: "missing_subject",
      parentFolderId: "",
      name: "Orphan",
      iconKey: "folder",
      iconColorHex: "#2563EB",
      customIconBase64: "",
      order: 0,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Create file and subjectLink inside nested folder
  await assertSucceeds(
    adminDb.collection("files").doc("file_in_fld").set({
      subjectId: "sub_phy",
      folderId: "fld_notes",
      title: "ভৌত রাশি হ্যান্ডনোট",
      driveFileId: "1AbCdEfGhIjKlMnOpQrStUvWxYz",
      driveUrl: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view",
      sizeBytes: 1200000,
      pages: 18,
      version: 1,
      order: 0,
      linkError: "",
      createdAt: now,
      updatedAt: now,
    })
  );
  await assertSucceeds(
    adminDb.collection("subjectLinks").doc("link_in_fld").set({
      subjectId: "sub_phy",
      folderId: "fld_notes",
      title: "ক্লাস ভিডিও",
      url: "https://youtube.com/watch?v=dQw4w9WgXcQ",
      linkType: "youtube",
      order: 0,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Active student reads folders, files, links; cannot mutate folders
  await assertSucceeds(activeDb.collection("folders").get());
  await assertFails(activeDb.collection("folders").doc("fld_ch1").update({ name: "Hack", updatedAt: now }));
  await assertFails(inactiveDb.collection("folders").get());
  await assertFails(unauthDb.collection("folders").get());

  // Clean up
  await assertSucceeds(adminDb.collection("subjectLinks").doc("link_in_fld").delete());
  await assertSucceeds(adminDb.collection("files").doc("file_in_fld").delete());
  await assertSucceeds(adminDb.collection("folders").doc("fld_notes").delete());
  await assertSucceeds(adminDb.collection("folders").doc("fld_ch1").delete());
  await assertSucceeds(adminDb.collection("subjects").doc("sub_phy").delete());
});



