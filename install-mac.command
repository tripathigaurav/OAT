#!/bin/bash
# ============================================================
# OAT — One-Click Installer for Mac
# ============================================================
# Works two ways:
#   1. curl -sL https://tripathigaurav.github.io/OAT/install-mac.command | bash
#   2. chmod +x install-mac.command && ./install-mac.command
# ============================================================

# Only clear/prompt if running interactively (not piped)
IS_INTERACTIVE=false
[[ -t 0 ]] && IS_INTERACTIVE=true

$IS_INTERACTIVE && clear
echo ""
echo "  ======================================================"
echo "  📅 OAT — Office Attendance Tracker"
echo "  🚀 One-Click Installer for Mac"
echo "  ======================================================"
echo ""

# --- Configuration ---
SCRIPT_VERSION="2.7"
GITHUB_BASE="https://tripathigaurav.github.io/OAT"
# Install to ~/.oat/ (local path) — NOT ~/Desktop which may be
# synced to OneDrive/iCloud. macOS blocks LaunchAgents from
# executing scripts in cloud-synced directories.
OAT_DIR="$HOME/.oat"
PLIST_NAME="com.oat.wifiattendance.plist"
SCRIPT_NAME="auto-attendance.sh"
LAUNCH_AGENTS="$HOME/Library/LaunchAgents"

# --- Step 1: Create directory ---
echo "  [1/5] Creating folder: $OAT_DIR"
mkdir -p "$OAT_DIR"
echo "        ✅ Done"
echo ""

# Detect if Desktop is cloud-synced (OneDrive/iCloud)
if [[ "$(readlink -f "$HOME/Desktop" 2>/dev/null || echo "$HOME/Desktop")" == *"CloudStorage"* ]] || \
   [[ -d "$HOME/Library/CloudStorage" && -L "$HOME/Desktop" ]]; then
    echo "        ℹ️  Cloud-synced Desktop detected — using ~/.oat/ (safe local path)"
    echo ""
fi

# --- Step 2: Download files ---
echo "  [2/5] Downloading files from GitHub..."

curl -sL "$GITHUB_BASE/$SCRIPT_NAME" -o "$OAT_DIR/$SCRIPT_NAME"
if [ $? -eq 0 ]; then
    echo "        ✅ Downloaded $SCRIPT_NAME"
else
    echo "        ❌ Failed to download $SCRIPT_NAME"
    echo "        Please check your internet connection."
    $IS_INTERACTIVE && read -p "  Press Enter to exit..."; exit 1
fi

curl -sL "$GITHUB_BASE/$PLIST_NAME" -o "$OAT_DIR/$PLIST_NAME"
if [ $? -eq 0 ]; then
    echo "        ✅ Downloaded $PLIST_NAME"
else
    echo "        ❌ Failed to download $PLIST_NAME"
    $IS_INTERACTIVE && read -p "  Press Enter to exit..."; exit 1
fi
echo ""

# --- Step 3: Set permissions & clear quarantine ---
echo "  [3/5] Setting permissions..."
chmod +x "$OAT_DIR/$SCRIPT_NAME"
xattr -cr "$OAT_DIR/$SCRIPT_NAME" 2>/dev/null
xattr -cr "$OAT_DIR/$PLIST_NAME" 2>/dev/null
echo "        ✅ Made script executable & cleared quarantine"
echo ""

# --- Step 4: Install LaunchAgent ---
echo "  [4/5] Installing LaunchAgent..."
mkdir -p "$LAUNCH_AGENTS"

# Unload old one if exists (both old and new API)
launchctl bootout gui/$(id -u) "$LAUNCH_AGENTS/$PLIST_NAME" 2>/dev/null
launchctl unload "$LAUNCH_AGENTS/$PLIST_NAME" 2>/dev/null

# Update plist with correct path
# The plist references a hardcoded script path — update it to match this user's directory
sed -i '' "s|<string>/.*auto-attendance.sh</string>|<string>$OAT_DIR/$SCRIPT_NAME</string>|g" "$OAT_DIR/$PLIST_NAME"

cp "$OAT_DIR/$PLIST_NAME" "$LAUNCH_AGENTS/"

# macOS 13+ (Ventura/Sonoma/Sequoia): use bootstrap; fallback to load for older macOS
LOAD_OK=false
launchctl bootstrap gui/$(id -u) "$LAUNCH_AGENTS/$PLIST_NAME" 2>/dev/null && LOAD_OK=true
if [ "$LOAD_OK" = false ]; then
    launchctl load "$LAUNCH_AGENTS/$PLIST_NAME" 2>/dev/null && LOAD_OK=true
fi

if [ "$LOAD_OK" = true ]; then
    echo "        ✅ LaunchAgent installed and loaded"
else
    echo "        ⚠️  LaunchAgent may need manual loading"
fi
echo ""

# --- Step 5: Verify ---
echo "  [5/5] Verifying installation..."
AGENT_LOADED=$(launchctl list | grep "com.oat.wifiattendance" 2>/dev/null)
if [ -n "$AGENT_LOADED" ]; then
    echo "        ✅ LaunchAgent is running!"
else
    echo "        ⚠️  LaunchAgent not detected (may need restart)"
fi
echo ""

# --- Done! ---
echo "  ======================================================"
echo "  🎉 SETUP COMPLETE!"
echo "  ======================================================"
echo ""
echo "  📁 Files installed to: $OAT_DIR"
echo "  🔄 LaunchAgent: Active"
echo "  📡 WiFi trigger: 'corp' network (NetApp)"
echo ""
echo "  ✅ Your attendance will auto-mark every time"
echo "     you connect to office WiFi. No action needed!"
echo ""
echo "  ⚠️  macOS 14/15 (Sonoma/Sequoia): If you see a"
echo "     'Background Item Added' notification, click it"
echo "     and Allow in System Settings → Login Items."
echo ""
echo "  🌐 Tracker: $GITHUB_BASE"
echo "  ======================================================"
echo ""

# Open the tracker to confirm. NOT ?automark=true: that marked today as a
# WiFi-verified office day without any network check, so installing at home
# counted as an office visit. ?installed=true only records the setup (and
# restores days from the office-day record); the LaunchAgent's RunAtLoad run
# of the script does the real network check and marks today if you're in.
RECORD_FILE="$OAT_DIR/office-days.txt"
if [ ! -f "$RECORD_FILE" ] && [ -f "$OAT_DIR/auto-attendance.log" ]; then
    grep "Opened attendance tracker" "$OAT_DIR/auto-attendance.log" 2>/dev/null | cut -c2-17 \
        | grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}$' \
        | awk '!seen[substr($0,1,10)]++' > "$RECORD_FILE" 2>/dev/null
fi
DAYS_PARAM=""
[ -s "$RECORD_FILE" ] && DAYS_PARAM=$(tail -n 70 "$RECORD_FILE" | tr -d ' :-' | grep -E '^[0-9]{12}$' | paste -sd, -)
OPEN_URL="$GITHUB_BASE/?installed=true&scriptver=$SCRIPT_VERSION"
[ -n "$DAYS_PARAM" ] && OPEN_URL="$OPEN_URL&days=$DAYS_PARAM"
open "$OPEN_URL"

echo "  Opening tracker in browser..."
echo ""
if $IS_INTERACTIVE; then
    read -p "  Press Enter to close this window..."
else
    echo "  ✅ All done! You can close this terminal."
fi
