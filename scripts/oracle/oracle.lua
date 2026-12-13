-- SPDX-License-Identifier: GPL-3.0-or-later
--[[
The TI oracle: runs a batch of Calculator entries through the real
TI-Nspire CX CAS (math.evalStr) and puts "input<TAB>answer" lines on the
clipboard, for scripts/oracle/compare.ts to check Axiom against.

How to run it (TI-Nspire CX CAS Student Software, or anything with Lua):
  1. File > New Document (keep the oracle in its own document, never in git).
     Close the "Add Calculator…" list with Esc.
  2. Insert > Script Editor > Insert Script, call it oracle.
  3. Paste this whole file into the editor and press Set Script (Ctrl+S).
     The page says "Copy the cases, click here, press Enter".
  4. Copy the cases: all of scripts/oracle/cases.txt, or a part of it (keep
     a case's "#before:" lines with it). About 200 lines at a time is safe.
  5. Click the script's page, then press Enter. It counts up as it goes;
     at "Done" the answers are on the clipboard.
  6. Paste them into eval-out/ti-answers.txt (git-ignored; append when you
     run in parts) and run: npx vite-node scripts/oracle/compare.ts
Saving the document is fine, but it stays on your computer: no .tns files or
TI output in the repo. All of cases.txt (about 320 entries) takes under a
minute in the Student Software.

A "#settings: Angle Mode=Gradian|Base=Hex" line evaluates the entries after it
in those Document Settings (math.setEvalSettings; the document's own are put
back after). The first answer line lists the names and values evalStr uses.
evalStr takes no Fix n and has no CAS Mode: check those by hand.
shortcut: compare.ts doesn't read #settings: lines yet; run AXIOM_SETTINGS per
group when comparing, until it does.

What evalStr can't do, so compare.ts lists these apart for checking by hand:
run a program (error 580), or show what a command that only stores results
gives (OneVar … answer nothing). x̄ is a TI code not yet mapped below.
--]]
platform.apilevel = "2.4"

local cases, out, i = {}, {}, 0
local status = "Copy the cases, click here, press Enter"

-- Same reading as compare.ts: "#before:" lines belong to the next entry, and
-- "#settings: Display Digits=Fix 2|Angle=Gradian" holds for every entry after
-- it until the next "#settings:" ("#settings:" alone is the document's own).
local function parse(text)
  local list, before, settings = {}, {}, {}
  for line in (text .. "\n"):gmatch("(.-)\r?\n") do
    line = line:match("^%s*(.-)%s*$")
    if line:sub(1, 8) == "#before:" then
      before[#before + 1] = line:sub(9):match("^%s*(.-)$")
    elseif line:sub(1, 10) == "#settings:" then
      settings = {}
      for pair in line:sub(11):gmatch("[^|]+") do
        local k, v = pair:match("^%s*(.-)%s*=%s*(.-)%s*$")
        if k then settings[#settings + 1] = { k, v } end
      end
    elseif line ~= "" and line:sub(1, 1) ~= "#" then
      list[#list + 1] = { input = line, before = before, settings = settings }
      before = {}
    end
  end
  return list
end

-- The document's own settings, put back between groups and at the end;
-- math.setEvalSettings changes only what the script's evalStr uses.
local original = nil
local function apply(settings)
  original = original or math.getEvalSettings()
  math.setEvalSettings(original)
  if #settings > 0 then return pcall(math.setEvalSettings, settings) end
  return true
end

-- TI's text form keeps some symbols in Unicode's private-use area (found by
-- trying each code in the TI software): code → how Axiom writes it.
local TI_CHARS = { [0xF03F] = "ℯ", [0xF02F] = "i", [0xF005] = "⁻¹", [0xF002] = "ᵀ", [0xF000] = "ᴇ", [0xF042] = "n", [0xF041] = "c" }
local function utf8(cp)
  return string.char(224 + math.floor(cp / 4096), 128 + math.floor(cp / 64) % 64, 128 + cp % 64)
end

-- An input in TI's text form: those symbols in TI's codes, and the keyboard's
-- d( (a user function there) as derivative(, the same command as the handheld's d.
local function ti(s)
  s = s:gsub("%f[%w_]d%(", "derivative("):gsub("%f[%a_]i%f[^%w_]", utf8(0xF02F))
  for _, cp in ipairs({ 0xF03F, 0xF005, 0xF002 }) do
    s = s:gsub(TI_CHARS[cp], utf8(cp))
  end
  return s
end

local function eval(s)
  local ok, r, err = pcall(math.evalStr, ti(s))
  if not ok then return nil, r end
  return r, err
end

-- An answer as the screen shows it: evalStr gives every digit, string() the
-- document's Display Digits. Then TI's symbols as Axiom writes them, and any
-- other private-use code as \u{XXXX} so it survives the clipboard.
local function shown(r)
  if r:find("%d%.") then
    local ok, s = pcall(math.evalStr, "string(" .. r .. ")")
    if ok and s then r = s:match('^"(.*)"$') or r end
  end
  return (r:gsub("[\238\239][\128-\191][\128-\191]", function(c)
    local a, b, d = c:byte(1, 3)
    local cp = (a - 224) * 4096 + (b - 128) * 64 + (d - 128)
    return TI_CHARS[cp] or string.format("\\u{%04X}", cp)
  end))
end

local function step()
  i = i + 1
  local c, answer = cases[i], nil
  if i == 1 or c.settings ~= cases[i - 1].settings then
    local ok, err = apply(c.settings)
    if not ok then answer = "Error in #settings: " .. tostring(err) end
  end
  for _, b in ipairs(c.before) do
    local r, err = eval(b)
    if not r then answer = "Error in #before " .. b .. ": " .. tostring(err) break end
  end
  if not answer then
    local r, err = eval(c.input)
    answer = r and shown(r) or ("Error " .. tostring(err))
  end
  out[#out + 1] = c.input .. "\t" .. answer
  -- Every entry starts clean, as compare.ts restarts Axiom's engine; ClearAZ leaves a locked variable.
  for _, s in ipairs({ c.input, unpack(c.before) }) do
    for name in s:gmatch("Lock%s+([%w_]+)") do eval("Unlock " .. name) end
  end
  eval("ClearAZ")
  if i < #cases then
    status = i .. " / " .. #cases
    timer.start(0.01)
  else
    if original then math.setEvalSettings(original) end
    clipboard.addText(table.concat(out, "\n"))
    status = "Done: " .. #out .. " answers on the clipboard"
  end
  platform.window:invalidate()
end

function on.timer()
  timer.stop()
  step()
end

function on.enterKey()
  cases, out, i = parse(clipboard.getText() or ""), {}, 0
  -- The settings' names and values as evalStr has them, first, to write #settings: lines from.
  local names = {}
  for _, kv in ipairs(math.getEvalSettings()) do names[#names + 1] = kv[1] .. "=" .. kv[2] end
  out[1] = "#settings now: " .. table.concat(names, "|")
  if #cases == 0 then
    status = "No cases on the clipboard"
  else
    status = "0 / " .. #cases
    timer.start(0.01)
  end
  platform.window:invalidate()
end

function on.paint(gc)
  gc:setFont("sansserif", "r", 11)
  gc:drawString(status, 6, 8, "top")
  if out[#out] then gc:drawString(out[#out], 6, 30, "top") end
end
