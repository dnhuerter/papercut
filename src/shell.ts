// The fixed HTML of the app window. Everything that changes is filled in by the modules
// in script/ and recordings/.
import { icon, logo } from "./icons";
import { COLORS, FONT_SIZES, PARAGRAPH_STYLES } from "./script/formats";
import { VOICES } from "./script/read/voices";

declare const __BUILD__: string;

const options = (list: [string, string][]) => list.map(([value, label]) => `<option value="${value}">${label}</option>`).join("");

const readBar = () => `
    <div class="readBar" id="readBar" role="group" aria-label="Table read" hidden>
      <button class="iconBtn" id="readPlay" title="Play from the cursor, or stop (Space)" aria-label="Play">${icon("play")}</button>
      <span class="label" id="readNow" role="status"></span>
      <label class="selectPill"><select id="readVoice" aria-label="AI voice">${options(Object.entries(VOICES))}</select>${icon("chevron", 12)}</label>
      <div class="menuWrap">
        <button class="pill small ghost" id="readSayBtn" title="How the AI voice says names and foreign words" aria-expanded="false">Pronunciation</button>
        <div class="menu readSay" id="readSay" hidden>
          <p>The voice speaks German. Write down how it should say other words, one per line.</p>
          <textarea id="readWords" aria-label="Pronunciation" placeholder="Signal and Noise = Signal änd Neus" spellcheck="false"></textarea>
        </div>
      </div>
      <button id="readLeft" title="Left out of the table read. Click to go there"></button>
      <button class="iconBtn" id="readClose" title="Close" aria-label="Close table read">${icon("close", 16)}</button>
    </div>`;

export const shell = () => `
<header class="top">
  <div class="topLeft">
    <span class="wordmark" title="Build ${__BUILD__}">script<i>to</i>pod</span>
  </div>
</header>
<div class="body">
  <!-- Corner controls: small buttons at both edges of the window. The panels open beside them. Left = script and text, right = audio.
       New tools are added as another .corner button in the matching column. -->
  <div class="cornerCol left" role="group" aria-label="Script actions">
    <button class="corner logoCorner" id="sidebarBtn" data-label="Scripts (⌘\\)" aria-label="Show or hide scripts">${logo(32)}</button>
    <label class="corner" data-label="Import script (.docx, .md, .txt)" aria-label="Import script">${icon("download", 18)}<input id="importInput" type="file" accept=".docx,.md,.markdown,.txt,.html,.htm" multiple hidden></label>
    <button class="corner" id="formatToggle" data-label="Formatting (⌥⌘F)" aria-label="Show or hide formatting" aria-pressed="true"><span class="aa">Aa</span></button>
    <button class="corner" id="rolesBtn" data-label="Who speaks: host, quotes and guesses to check" aria-label="Show or hide who speaks" aria-pressed="true">${icon("speakers", 18)}<span id="rolesOpen"></span></button>
    <div class="menuWrap">
      <button class="corner" id="exportBtn" data-label="Export" aria-label="Export" aria-haspopup="menu" aria-expanded="false">${icon("upload", 18)}</button>
      <div class="menu up" id="exportMenu" role="menu" hidden>
        <button role="menuitem" data-export="print">${icon("download", 16)}Print or save as PDF (⌘P)</button>
        <button role="menuitem" data-export="html">${icon("download", 16)}Script for Word (.html)</button>
        <button role="menuitem" data-export="txt">${icon("download", 16)}Plain text (.txt)</button>
        <button role="menuitem" data-export="aaf">${icon("download", 16)}Rough cut for the audio editor (AAF + WAV)</button>
      </div>
    </div>
    <button class="corner" id="themeBtn">${icon("contrast", 18)}</button>
  </div>
  <aside class="sidebar" id="sidebar">
    <div class="sideHead">
      <span class="label"><span id="scriptCount">0</span>&nbsp; Scripts</span>
    </div>
    <label class="search">${icon("search", 16)}<input id="search" type="search" placeholder="Search scripts…" aria-label="Search scripts"></label>
    <div class="sideActions">
      <button class="pill small" id="newScript">+ Script</button>
      <button class="pill small" id="newFolder">+ Folder</button>
    </div>
    <nav class="tree" id="tree" aria-label="Scripts"></nav>
    <div class="sideHead contentsHead"><span class="label">Contents</span></div>
    <ol class="outline" id="outline"></ol>
  </aside>
  <main class="workspace" id="workspace">
    ${readBar()}
    <div class="formatbar" id="formatbar" role="toolbar" aria-label="Formatting">
      <div class="group">
        <button class="iconBtn" data-cmd="undo" title="Undo (⌘Z)" aria-label="Undo">${icon("undo")}</button>
        <button class="iconBtn" data-cmd="redo" title="Redo (⇧⌘Z)" aria-label="Redo">${icon("redo")}</button>
      </div>
      <span class="sep"></span>
      <div class="group">
        <label class="selectPill wide"><select id="styleSelect" aria-label="Paragraph style">${options(PARAGRAPH_STYLES)}</select>${icon("chevron", 12)}</label>
        <label class="selectPill"><select id="sizeSelect" aria-label="Font size">${options(FONT_SIZES.map((s) => [String(s), String(s)]))}</select>${icon("chevron", 12)}</label>
      </div>
      <span class="sep"></span>
      <div class="group">
        <button class="iconBtn txt" data-cmd="bold" title="Bold (⌘B)" aria-label="Bold"><b>B</b></button>
        <button class="iconBtn txt" data-cmd="italic" title="Italic (⌘I)" aria-label="Italic"><i>I</i></button>
        <button class="iconBtn txt" data-cmd="underline" title="Underline (⌘U)" aria-label="Underline"><u>U</u></button>
        <button class="iconBtn txt" data-cmd="strike" title="Strikethrough (⇧⌘X)" aria-label="Strikethrough"><s>S</s></button>
        <div class="menuWrap">
          <button class="iconBtn txt" id="colorBtn" title="Text color" aria-label="Text color" aria-expanded="false"><span class="colorA">A<span class="colorBar" id="colorBar"></span></span></button>
          <div class="menu palette" id="palette" hidden>${COLORS.map(([n, c]) => `<button class="swatch" data-color="${c}" title="${n}" aria-label="${n}" style="--c:${c || "var(--ink)"}"></button>`).join("")}</div>
        </div>
      </div>
      <span class="sep"></span>
      <div class="group">
        <button class="iconBtn" id="alignBtn" title="Align left · click to cycle" aria-label="Alignment">${icon("alignleft")}</button>
        <button class="iconBtn" data-cmd="bulletList" title="Bullet list (⇧⌘8)" aria-label="Bullet list">${icon("bullets")}</button>
        <button class="iconBtn" data-cmd="orderedList" title="Numbered list (⇧⌘7)" aria-label="Numbered list">${icon("numbers")}</button>
        <button class="iconBtn" data-cmd="pageBreak" title="Page break (⌘Enter)" aria-label="Page break">${icon("pageBreak")}</button>
      </div>
      <span class="sep"></span>
      <button class="pill small ghost" id="commentBtn" title="Comment on selection (⌥⌘M)">${icon("comment")}Comment</button>
      <span class="stats label"><span id="stats"></span><span id="pageCount"></span></span>
    </div>
    <div class="scroller" id="scroller">
      <div class="pageRow">
        <article class="page" id="page">
          <style id="runningPrint"></style>
          <div id="sheets" aria-hidden="true"></div>
          <div class="pageMeta label" id="pageMeta"></div>
          <h1 class="docTitle" id="docTitle" contenteditable="true" spellcheck="true" data-placeholder="Untitled script" aria-label="Script title"></h1>
          <div id="roles" role="group" aria-label="Who speaks"></div>
          <div id="editor"></div>
        </article>
        <aside class="comments" id="comments" aria-label="Comments"></aside>
      </div>
      <div class="empty" id="empty" hidden>
        <h2>Space for your <i>next story.</i></h2>
        <p>Write a new script or drop a .docx, .md or .txt file anywhere.</p>
        <button class="choose" id="emptyNew"><span class="mono">01</span><span>Write a new script</span><span aria-hidden="true">→</span></button>
        <label class="choose"><span class="mono">02</span><span>Import a file<input id="emptyImport" type="file" accept=".docx,.md,.markdown,.txt,.html,.htm" multiple hidden></span><span aria-hidden="true">→</span></label>
      </div>
    </div>
  </main>
  <aside class="sources" id="sources" aria-label="Recordings"></aside>
  <div class="cornerCol right" role="group" aria-label="Audio actions">
    <button class="corner" id="readBtn" data-label="Table read: hear the script with an AI voice" aria-label="Table read">${icon("tableRead", 18)}</button>
    <button class="corner" id="recordingsBtn" data-label="Browse recordings (⌘J)" aria-label="Browse recordings">${icon("wave", 18)}</button>
    <button class="corner" id="searchRecBtn" data-label="Search what was said (all transcripts)" aria-label="Search transcripts">${icon("search", 18)}</button>
    <button class="corner" id="addRecBtn" data-label="Open folder or files…" aria-label="Open folder or files">${icon("folderPlus", 18)}</button>
  </div>
</div>
<div class="dropOverlay" id="dropOverlay" hidden><div>Drop to import script</div></div>
<div class="toast" id="toast" hidden></div>
`;
