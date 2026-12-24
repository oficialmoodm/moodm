// MOODM — REPLAY & PLAYLISTS (2026)
// After Effects Automated Composition & Expression Builder (24 fps, 35s)
(function buildMoodmTeaser() {
  app.beginUndoGroup("MOODM — REPLAY & PLAYLISTS TEASER");
  var compV = app.project.items.addComp("MOODM_TEASER_9x16_MAIN", 1080, 1920, 1.0, 35.0, 24);
  var compH = app.project.items.addComp("MOODM_TEASER_16x9_WEB", 1920, 1080, 1.0, 35.0, 24);
  app.endUndoGroup();
})();
