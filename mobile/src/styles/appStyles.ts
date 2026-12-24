import { Platform, StyleSheet } from "react-native";

export const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  authScroll: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingVertical: 36,
  },
  authArt: {
    position: "absolute",
    top: -40,
    right: -60,
    opacity: 0.5,
  },
  authPanel: {
    width: "100%",
    maxWidth: 380,
    alignSelf: "center",
  },
  back: {
    marginBottom: 16,
    alignSelf: "flex-start",
  },
  brandIcon: {
    width: 64,
    height: 64,
    alignSelf: "center",
  },
  wordmark: {
    fontSize: 42,
    fontWeight: "700",
    letterSpacing: -1.8,
    textAlign: "center",
    marginTop: 8,
  },
  tagline: {
    fontSize: 15,
    textAlign: "center",
    marginTop: 4,
    marginBottom: 28,
  },
  authButtonsStack: {
    gap: 12,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    borderRadius: 14,
    gap: 8,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: "700",
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 15,
    fontWeight: "600",
  },
  guestLink: {
    alignSelf: "center",
    marginTop: 12,
    padding: 8,
  },
  linkText: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  formStack: {
    gap: 12,
  },
  input: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  passwordWrap: {
    flexDirection: "row",
    alignItems: "center",
    position: "relative",
  },
  revealBtn: {
    position: "absolute",
    right: 14,
    padding: 6,
  },
  consentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginVertical: 4,
  },
  consentText: {
    fontSize: 12.5,
  },
  alertMsg: {
    fontSize: 13,
    textAlign: "center",
    marginTop: 14,
    fontWeight: "600",
  },
  appContainer: {
    flex: 1,
  },
  appHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  appWordmark: {
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -1,
  },
  themePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  themePillText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  headerRightActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  profileAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  mainScroll: {
    flex: 1,
  },
  mainScrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
  },
  tabSection: {
    gap: 14,
  },
  titleRow: {
    marginBottom: 4,
  },
  pageHeading: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.8,
  },
  pageSub: {
    fontSize: 13.5,
    marginTop: 3,
  },
  greetingSmall: {
    fontSize: 13,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  subTabNav: {
    flexDirection: "row",
    borderRadius: 14,
    borderWidth: 1,
    padding: 3,
    gap: 4,
  },
  subTabBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "transparent",
    gap: 6,
  },
  subTabBtnText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  sectionHeading: {
    fontSize: 16,
    fontWeight: "700",
    marginTop: 6,
    letterSpacing: -0.3,
  },
  sectionSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  trackRowCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  trackThumb: {
    width: 50,
    height: 50,
    borderRadius: 10,
  },
  trackInfoCol: {
    flex: 1,
  },
  trackTitleText: {
    fontSize: 14.5,
    fontWeight: "700",
  },
  trackArtistText: {
    fontSize: 12.5,
    marginTop: 2,
  },
  tagBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  genreTag: {
    fontSize: 10.5,
    fontWeight: "500",
  },
  vaultedTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  vaultedTagText: {
    fontSize: 10,
    fontWeight: "700",
  },
  trackActionWrap: {
    paddingRight: 4,
  },
  playRoundBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  heroPlayerCard: {
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
  },
  heroCardHeader: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  heroCardLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  heroCenterContent: {
    alignItems: "center",
    marginVertical: 12,
  },
  heroTrackName: {
    fontSize: 18,
    fontWeight: "800",
    marginTop: 8,
  },
  heroTrackArtist: {
    fontSize: 13,
    marginTop: 2,
  },
  heroPlayBar: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
    borderRadius: 12,
    gap: 8,
    marginTop: 4,
  },
  heroPlayBarText: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  metricsTwoCol: {
    flexDirection: "row",
    gap: 10,
  },
  metricCard: {
    flex: 1,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  metricBig: {
    fontSize: 20,
    fontWeight: "800",
  },
  metricLabel: {
    fontSize: 11.5,
    marginTop: 4,
  },
  horizontalScroll: {
    gap: 12,
    paddingVertical: 4,
  },
  horizontalCard: {
    width: 130,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  horizCardArt: {
    width: "100%",
    height: 110,
    borderRadius: 10,
    marginBottom: 8,
  },
  horizCardTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  horizCardSub: {
    fontSize: 11,
    marginTop: 2,
  },
  filterPillsRow: {
    flexDirection: "row",
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
  },
  filterPillText: {
    fontSize: 12.5,
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  historyTime: {
    fontSize: 12,
    marginRight: 6,
  },
  libraryRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  chartCard: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  cardHeaderTitle: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 14,
  },
  chartBarsWrap: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    height: 120,
  },
  chartCol: {
    alignItems: "center",
    flex: 1,
  },
  chartBar: {
    width: 24,
    borderRadius: 4,
  },
  chartDayLabel: {
    fontSize: 11,
    marginTop: 6,
    fontWeight: "600",
  },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    gap: 14,
  },
  largeAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  profileName: {
    fontSize: 16,
    fontWeight: "700",
  },
  profileEmail: {
    fontSize: 12.5,
    marginTop: 2,
  },
  themeGrid: {
    gap: 8,
  },
  themeCardOption: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    gap: 12,
  },
  themeColorBlob: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  themeOptionTitle: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  themeOptionSub: {
    fontSize: 11,
    marginTop: 2,
  },
  settingsCard: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  switchSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  keyToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  keyToggleText: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  keyDisplay: {
    padding: 10,
    borderRadius: 8,
    backgroundColor: "rgba(0, 0, 0, 0.3)",
    marginTop: 10,
  },
  keyText: {
    fontSize: 13,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
    textAlign: "center",
    fontWeight: "600",
  },
  importBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
    marginTop: 4,
  },
  importBtnText: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  signOutBtn: {
    paddingVertical: 12,
    alignItems: "center",
  },
  signOutText: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  appVersion: {
    fontSize: 11.5,
    textAlign: "center",
    marginTop: 14,
  },
  emptyCard: {
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  emptySub: {
    fontSize: 12.5,
    textAlign: "center",
    lineHeight: 18,
  },
  primaryBtnSmall: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 4,
  },
  primaryBtnSmallText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  bottomPad: {
    height: 70,
  },
  bottomTabBar: {
    flexDirection: "row",
    borderTopWidth: 1,
    paddingTop: 8,
    paddingBottom: Platform.OS === "ios" ? 22 : 10,
    justifyContent: "space-around",
  },
  tabBarItem: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  tabBarLabel: {
    fontSize: 10,
    marginTop: 3,
  },
  privacyShield: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 9999,
  },
});
