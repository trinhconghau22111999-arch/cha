package com.desktopmini.launcher

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import java.text.Normalizer

/**
 * Tìm kiếm trong trang Cài đặt của TV (giống Ctrl+F): nút "🔍 Tìm" nổi trên trang Cài đặt hệ thống,
 * bấm vào hiện thanh nhập chữ; tự cuộn trang tới mục có chữ đó và tô khung vàng. Không phân biệt hoa/thường và dấu tiếng Việt.
 * Chạy bằng dịch vụ trợ năng (đọc nội dung cửa sổ Cài đặt). Chỉ hiện khi app TV mở Cài đặt từ thanh dưới.
 */
class SettingsSearch(private val svc: AccessibilityService) {
    private val wm = svc.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private val ui = Handler(Looper.getMainLooper())
    private val dp = svc.resources.displayMetrics.density

    private var armed = false
    private var inSettings = false
    private var fab: TextView? = null
    private var bar: LinearLayout? = null
    private var edit: EditText? = null
    private var count: TextView? = null
    private var mark: View? = null

    private var gen = 0
    private var curTop = -1
    private var curLeft = -1
    private var curText = ""
    private var wrapped = false
    private val hideMark = Runnable { removeMark() }
    private val live = Runnable { find(true, true) }

    fun barOpen() = bar != null

    // ---------------- Bật / tắt theo trạng thái ----------------

    /** App TV vừa mở Cài đặt hệ thống: cho phép hiện nút tìm kiếm khi cửa sổ Cài đặt hiện lên. */
    fun arm() { armed = true; inSettings = true; ui.postDelayed({ if (armed && inSettings) showFab() }, 700) }

    /** App TV quay lại phía trước (hoặc dịch vụ tắt): gỡ hết. */
    fun disarm() { armed = false; inSettings = false; closeAll() }

    /** Gọi khi cửa sổ khác lên phía trước (typeWindowStateChanged). */
    fun onWindow(pkg: String?) {
        if (!armed || pkg == null || pkg == svc.packageName) return
        val p = pkg.lowercase()
        if (p.contains("settings")) { inSettings = true; if (bar == null) showFab() }
        else if (p.contains("systemui") || p.contains("inputmethod") || p.contains("keyboard") || p.contains("latin")) return
        else { inSettings = false; closeAll() }
    }

    private fun closeAll() {
        ui.removeCallbacks(live); gen++
        removeMark(); removeBar(); removeFab()
    }

    // ---------------- Nút nổi + thanh tìm ----------------

    private fun px(v: Int) = (v * dp).toInt()

    private fun btn(label: String, onClick: () -> Unit): TextView = TextView(svc).apply {
        text = label; setTextColor(Color.WHITE); textSize = 18f; gravity = Gravity.CENTER
        setPadding(px(14), px(8), px(14), px(8)); isFocusable = true; isClickable = true
        background = GradientDrawable().apply { cornerRadius = px(8).toFloat(); setColor(0xFF3C4043.toInt()) }
        setOnClickListener { onClick() }
        setOnFocusChangeListener { v, f -> (v.background as? GradientDrawable)?.setColor(if (f) 0xFFE8421C.toInt() else 0xFF3C4043.toInt()) }
    }

    private fun showFab() {
        if (fab != null || bar != null) return
        val t = btn("🔍 Tìm") { openBar() }.apply {
            background = GradientDrawable().apply { cornerRadius = px(26).toFloat(); setColor(0xFFE8421C.toInt()) }
            setOnFocusChangeListener(null); setPadding(px(22), px(12), px(22), px(12)); textSize = 20f
        }
        val p = WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT).apply { gravity = Gravity.BOTTOM or Gravity.END; x = px(24); y = px(24) }
        try { wm.addView(t, p); fab = t } catch (e: Exception) { }
    }

    private fun removeFab() { try { fab?.let { wm.removeView(it) } } catch (e: Exception) { }; fab = null }

    private fun openBar() {
        if (bar != null) return
        removeFab()
        val box = object : LinearLayout(svc) {
            override fun dispatchKeyEvent(ev: KeyEvent): Boolean {
                if (ev.keyCode == KeyEvent.KEYCODE_BACK) { if (ev.action == KeyEvent.ACTION_UP) closeBar(); return true }
                return super.dispatchKeyEvent(ev)
            }
        }.apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(0xF0202124.toInt()); setPadding(px(16), px(10), px(16), px(10))
        }
        val e = EditText(svc).apply {
            hint = "Tìm trong Cài đặt (như Ctrl+F)"; setHintTextColor(0xFF9AA0A6.toInt()); setTextColor(Color.WHITE); textSize = 20f
            setSingleLine(true); inputType = InputType.TYPE_CLASS_TEXT; imeOptions = EditorInfo.IME_ACTION_SEARCH
            background = GradientDrawable().apply { cornerRadius = px(8).toFloat(); setColor(0xFF3C4043.toInt()) }
            setPadding(px(14), px(8), px(14), px(8))
            setOnEditorActionListener { _, _, ev -> if (ev == null || ev.action == KeyEvent.ACTION_DOWN) find(true, false); true }
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) { }
                override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) { }
                override fun afterTextChanged(s: Editable?) { ui.removeCallbacks(live); gen++; ui.postDelayed(live, 600) }
            })
        }
        val c = TextView(svc).apply { setTextColor(0xFFBDC1C6.toInt()); textSize = 15f; setPadding(px(12), 0, px(12), 0) }
        box.addView(e, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        box.addView(c)
        val gap = LinearLayout.LayoutParams(-2, -2).apply { leftMargin = px(8) }
        box.addView(btn("▲ Trước") { find(false, false) }, gap)
        box.addView(btn("▼ Tiếp") { find(true, false) }, gap)
        box.addView(btn("✕") { closeBar() }, gap)
        val p = WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT).apply {
            gravity = Gravity.TOP or Gravity.START
            softInputMode = WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE or WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING
        }
        try { wm.addView(box, p); bar = box; edit = e; count = c; e.requestFocus() } catch (ex: Exception) { bar = null; showFab() }
    }

    private fun removeBar() { try { bar?.let { wm.removeView(it) } } catch (e: Exception) { }; bar = null; edit = null; count = null }

    private fun closeBar() {
        ui.removeCallbacks(live); gen++
        removeMark(); removeBar()
        if (armed && inSettings) showFab()
    }

    // ---------------- Gõ từ điện thoại / Enter ----------------

    /** Chữ gõ từ điện thoại khi thanh tìm đang mở: vào thẳng ô tìm. Trả false nếu thanh không mở. */
    fun typeText(del: Int, ins: String): Boolean {
        val e = edit ?: return false
        val t = e.text ?: return false
        var a = e.selectionStart; var b = e.selectionEnd
        if (a < 0 || b < 0) { a = t.length; b = t.length }
        val s = minOf(a, b); val en = maxOf(a, b)
        val from = if (s != en) s else (s - del).coerceAtLeast(0)
        t.replace(from, en, ins)
        e.setSelection((from + ins.length).coerceAtMost(t.length))
        return true
    }

    fun enter(): Boolean { if (edit == null) return false; find(true, false); return true }

    // ---------------- Tìm ----------------

    private fun norm(s: CharSequence?): String {
        if (s == null) return ""
        val d = Normalizer.normalize(s.toString(), Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "")
        return d.replace('đ', 'd').replace('Đ', 'D').lowercase().trim()
    }

    private fun roots(): List<AccessibilityNodeInfo> {
        val out = ArrayList<AccessibilityNodeInfo>()
        if (Build.VERSION.SDK_INT < 21) return out
        try {
            for (w in svc.windows) {
                if (w.type != AccessibilityWindowInfo.TYPE_APPLICATION) continue
                val r = w.root ?: continue
                if (r.packageName?.toString() != svc.packageName) out.add(r)
            }
        } catch (e: Exception) { }
        if (out.isEmpty()) {
            try { svc.rootInActiveWindow?.let { if (it.packageName?.toString() != svc.packageName) out.add(it) } } catch (e: Exception) { }
        }
        return out
    }

    private fun walk(n: AccessibilityNodeInfo, depth: Int, f: (AccessibilityNodeInfo) -> Unit) {
        if (depth > 60) return
        f(n)
        for (i in 0 until n.childCount) { val c = try { n.getChild(i) } catch (e: Exception) { null } ?: continue; walk(c, depth + 1, f) }
    }

    private class Hit(val node: AccessibilityNodeInfo, val rect: Rect, val text: String)

    private fun collect(q: String): List<Hit> {
        val out = ArrayList<Hit>()
        for (r in roots()) walk(r, 0) { n ->
            val t = n.text ?: n.contentDescription
            if (t != null && n.isVisibleToUser && norm(t).contains(q)) {
                val rc = Rect(); n.getBoundsInScreen(rc)
                if (!rc.isEmpty) out.add(Hit(n, rc, t.toString()))
            }
        }
        out.sortWith(compareBy({ it.rect.top }, { it.rect.left }))
        return out
    }

    private fun findScrollable(): AccessibilityNodeInfo? {
        var best: AccessibilityNodeInfo? = null; var area = -1L
        for (r in roots()) walk(r, 0) { n ->
            if (n.isScrollable && n.isVisibleToUser) {
                val rc = Rect(); n.getBoundsInScreen(rc)
                val a = rc.width().toLong() * rc.height()
                if (a > area) { area = a; best = n }
            }
        }
        return best
    }

    private fun signature(): Int {
        var h = 17
        for (r in roots()) walk(r, 0) { n ->
            val t = n.text
            if (t != null && n.isVisibleToUser) { val rc = Rect(); n.getBoundsInScreen(rc); h = h * 31 + t.hashCode(); h = h * 31 + rc.top }
        }
        return h
    }

    private fun resetCur(fwd: Boolean) { curTop = if (fwd) -1 else Int.MAX_VALUE; curLeft = curTop; curText = "" }

    /** [fresh] = chữ tìm vừa đổi: bắt đầu từ mục đầu tiên đang thấy trên màn hình. */
    fun find(fwd: Boolean, fresh: Boolean) {
        val e = edit ?: return
        if (norm(e.text).isEmpty()) { removeMark(); count?.text = ""; return }
        ui.removeCallbacks(live)
        gen++; wrapped = false
        if (fresh || curText.isEmpty() && curTop == -1) resetCur(fwd)
        step(fwd, gen, false, 0)
    }

    private fun step(fwd: Boolean, g: Int, scrolled: Boolean, n: Int) {
        if (g != gen) return
        val q = norm(edit?.text)
        if (q.isEmpty()) return
        val ms = collect(q)
        count?.text = if (ms.isEmpty()) "" else "${ms.size} trên màn hình"
        val pick = if (scrolled) {
            val c = ms.filter { it.text != curText }
            if (fwd) c.firstOrNull() else c.lastOrNull()
        } else if (fwd) ms.firstOrNull { it.rect.top > curTop || (it.rect.top == curTop && it.rect.left > curLeft) }
        else ms.lastOrNull { it.rect.top < curTop || (it.rect.top == curTop && it.rect.left < curLeft) }
        if (pick != null) { show(pick); return }
        if (n >= 60) { fail(); return }
        scrollOnce(fwd, g) { changed -> if (changed) step(fwd, g, true, n + 1) else endReached(fwd, g) }
    }

    private fun endReached(fwd: Boolean, g: Int) {
        if (g != gen) return
        if (wrapped) { fail(); return }
        wrapped = true
        wrapBack(fwd, g, 0)
    }

    private fun wrapBack(fwd: Boolean, g: Int, k: Int) {
        if (g != gen) return
        if (k >= 60) { resetCur(fwd); step(fwd, g, false, 0); return }
        scrollOnce(!fwd, g) { changed -> if (changed) wrapBack(fwd, g, k + 1) else { resetCur(fwd); step(fwd, g, false, 0) } }
    }

    private fun scrollOnce(fwd: Boolean, g: Int, cont: (Boolean) -> Unit) {
        val sc = findScrollable()
        val before = signature()
        val ok = sc?.performAction(if (fwd) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD) == true
        if (!ok) { cont(false); return }
        ui.postDelayed({ if (g == gen) cont(signature() != before) }, 450)
    }

    private fun fail() {
        removeMark()
        Toast.makeText(svc, "Không tìm thấy trong trang Cài đặt này", Toast.LENGTH_SHORT).show()
    }

    // ---------------- Tô khung mục tìm thấy ----------------

    private fun show(h: Hit) {
        curTop = h.rect.top; curLeft = h.rect.left; curText = h.text
        // đưa ô chọn của Cài đặt tới mục này để bấm OK trên remote là mở được
        try {
            var n: AccessibilityNodeInfo? = h.node
            while (n != null && !n.isFocusable) n = n.parent
            n?.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
        } catch (e: Exception) { }
        removeMark()
        val pad = px(6)
        val v = object : View(svc) {
            private val p = Paint(Paint.ANTI_ALIAS_FLAG)
            override fun onDraw(c: Canvas) {
                p.style = Paint.Style.FILL; p.color = 0x55FFEB3B; c.drawRoundRect(0f, 0f, width.toFloat(), height.toFloat(), 14f, 14f, p)
                p.style = Paint.Style.STROKE; p.strokeWidth = 6f; p.color = 0xFFFFC107.toInt()
                c.drawRoundRect(3f, 3f, width - 3f, height - 3f, 14f, 14f, p)
            }
        }
        val p = WindowManager.LayoutParams(h.rect.width() + pad * 2, h.rect.height() + pad * 2,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT).apply { gravity = Gravity.TOP or Gravity.START; x = h.rect.left - pad; y = h.rect.top - pad }
        try { wm.addView(v, p); mark = v } catch (e: Exception) { }
        ui.removeCallbacks(hideMark); ui.postDelayed(hideMark, 8000)
    }

    private fun removeMark() {
        ui.removeCallbacks(hideMark)
        try { mark?.let { wm.removeView(it) } } catch (e: Exception) { }
        mark = null
    }
}
