package com.desktopmini.launcher

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.TextView
import android.widget.Toast
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream
import java.util.zip.ZipInputStream

/**
 * Màn hình "Tệp": liệt kê mọi tệp nhận về (và ghi hình) còn trên máy. Dòng đầu là TỔNG TỆP, kèm nút
 * "Cài đặt thời gian xoá" (mặc định 1 giờ; đổi 1 ngày / 3 ngày / 7 ngày / 1 tháng / vĩnh viễn) - một cài đặt
 * CHUNG cho tất cả tệp (FileKeep). Chạm nút để chọn, hoặc ◀ ▶ trên remote để đổi. ▲▼ chọn tệp, OK mở tệp; tệp .apk thì mở trình cài đặt.
 * Nhận tệp .apk mới thì RemoteHub đưa app lên trước, mở màn này và chọn sẵn tệp đó.
 */
class FilesPane(private val act: Activity, private val source: () -> List<File>) {
    val view = FrameLayout(act)

    /** ▼ ở dòng cuối: đưa ô chọn xuống thanh dưới (MainActivity gán). */
    var onExitDown: () -> Unit = { }

    /** Mở tệp .ipynb: MainActivity chuyển sang Trình duyệt, mở Colab và nhét tệp vào "Tải sổ tay lên". */
    var onOpenIpynb: (File) -> Unit = { }

    /** Mở ghi chú (.ghichu.html) bằng trang Ghi chú để sửa tiếp. */
    var onOpenNote: (File) -> Unit = { }

    private val ui = Handler(Looper.getMainLooper())
    private val header = TextView(act)
    private val settingBtn = TextView(act)
    private val empty = TextView(act)
    private val list = ListView(act)
    private val trashBtn = TextView(act)
    private val trashRoot = FrameLayout(act)
    private val trashTitle = TextView(act)
    private val trashEmpty = TextView(act)
    private val trashList = ListView(act)
    private var emptyAllBtn: TextView? = null
    private var trashItems: List<FileTrash.Item> = emptyList()
    private var trashSel = 0
    private var inTrash = false
    private var items: List<File> = emptyList()
    private var sel = 0
    private var longFired = false          // vừa nhấn giữ xong: bỏ qua cú nhả tay (không mở tệp)
    private var extracting = false

    private fun dp(v: Int) = (v * act.resources.displayMetrics.density).toInt()

    private val tick = object : Runnable {
        override fun run() { refresh(items.getOrNull(sel)?.name); ui.postDelayed(this, 30000) }
    }

    private val adapter = object : BaseAdapter() {
        override fun getCount() = items.size
        override fun getItem(i: Int) = items[i]
        override fun getItemId(i: Int) = i.toLong()
        override fun getView(i: Int, cv: View?, parent: ViewGroup?): View {
            val row = (cv as? LinearLayout) ?: LinearLayout(act).apply {
                orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(18), dp(10), dp(6), dp(10))             // lề phải nhỏ: nút Xoá sát cạnh phải màn hình
                val txt = LinearLayout(act).apply {
                    orientation = LinearLayout.VERTICAL
                    addView(TextView(act).apply {
                        setTextColor(0xFF212121.toInt()); textSize = 17f
                        typeface = android.graphics.Typeface.DEFAULT_BOLD
                        maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.MIDDLE
                    })
                    addView(TextView(act).apply { setTextColor(0xFF546E7A.toInt()); textSize = 13f })
                }
                addView(txt, LinearLayout.LayoutParams(0, -2, 1f))
                addView(pill("Xoá", 0xFFD32F2F.toInt()), LinearLayout.LayoutParams(-2, -2).apply { leftMargin = dp(10) })
            }
            val f = items[i]
            val apk = isApk(f)
            val txt = row.getChildAt(0) as LinearLayout
            (txt.getChildAt(0) as TextView).text = if (isNote(f)) "📝 " + f.name.removeSuffix(".ghichu.html") else (if (apk) "📦 " else "") + f.name
            (txt.getChildAt(1) as TextView).text = describe(f, apk)
            (row.getChildAt(1) as TextView).setOnClickListener { deleteAt(i) }      // Xoá ngay tệp này (vào thùng rác)
            val frame = if (i == sel) GradientDrawable().apply {          // dòng đang chọn: nền xanh neon mờ + viền sáng
                cornerRadius = dp(8).toFloat(); setColor(0x3300ACC1); setStroke(dp(2), 0xFF00ACC1.toInt())
            } else null
            row.background = frame
            if (isZip(f)) attachLongPress(row, i)
            else row.setOnTouchListener(null)
            return row
        }
    }

    init {
        view.setBackgroundColor(0xFFFFFFFF.toInt())
        val col = LinearLayout(act).apply { orientation = LinearLayout.VERTICAL }
        header.apply {
            setTextColor(0xFF00838F.toInt()); textSize = 15f; setPadding(dp(18), dp(10), dp(18), dp(8))
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setBackgroundColor(0xFFFFFFFF.toInt())
        }
        val bar = LinearLayout(act).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(0xFFFFFFFF.toInt())
        }
        bar.addView(header, LinearLayout.LayoutParams(0, -2, 1f))
        trashBtn.apply {                       // góc phải trên: mở thùng rác
            setPill(this, 0xFF546E7A.toInt()); setOnClickListener { openTrash() }
        }
        bar.addView(trashBtn, LinearLayout.LayoutParams(-2, -2).apply { rightMargin = dp(6) })
        col.addView(bar, LinearLayout.LayoutParams(-1, -2))
        settingBtn.apply {
            setTextColor(0xFFE65100.toInt()); textSize = 14f; setPadding(dp(18), dp(8), dp(18), dp(10))
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setBackgroundColor(0xFFFFFFFF.toInt())
            setOnClickListener { chooseKeep() }
        }
        col.addView(settingBtn, LinearLayout.LayoutParams(-1, -2))
        list.apply {
            adapter = this@FilesPane.adapter
            divider = android.graphics.drawable.ColorDrawable(0x00000000)
            dividerHeight = dp(4)
            setPadding(dp(10), dp(6), dp(10), dp(6)); clipToPadding = false
            isFocusable = false; isFocusableInTouchMode = false
            setOnItemClickListener { _, _, pos, _ ->
                if (longFired) { longFired = false; return@setOnItemClickListener }
                sel = pos; this@FilesPane.adapter.notifyDataSetChanged(); updateHeader(); open(pos) }
        }
        col.addView(list, LinearLayout.LayoutParams(-1, 0, 1f))
        view.addView(col, FrameLayout.LayoutParams(-1, -1))
        empty.apply {
            text = "Chưa có tệp nào.\nTệp nhận từ điện thoại sẽ hiện ở đây."
            setTextColor(0xFF78909C.toInt()); textSize = 18f; gravity = Gravity.CENTER
        }
        view.addView(empty, FrameLayout.LayoutParams(-1, -1))
    }

    /** Nút bo tròn (Xoá / Khôi phục / Thùng rác...). */
    private fun setPill(t: TextView, color: Int) {
        t.apply {
            setTextColor(Color.WHITE); textSize = 14f; gravity = Gravity.CENTER
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setPadding(dp(14), dp(8), dp(14), dp(8)); minHeight = dp(40)
            isClickable = true; isFocusable = false
            background = GradientDrawable().apply { cornerRadius = dp(8).toFloat(); setColor(color) }
        }
    }

    private fun pill(text: String, color: Int): TextView = TextView(act).also { it.text = text; setPill(it, color) }

    /** Xoá ngay một tệp: chuyển vào thùng rác (còn khôi phục được). */
    private fun deleteAt(i: Int) {
        val f = items.getOrNull(i) ?: return
        val keep = if (i == sel) (items.getOrNull(i + 1) ?: items.getOrNull(i - 1))?.name else items.getOrNull(sel)?.name
        if (FileTrash.trash(act, f)) Toast.makeText(act, "Đã chuyển vào thùng rác: " + f.name, Toast.LENGTH_SHORT).show()
        else Toast.makeText(act, "Không xoá được tệp này", Toast.LENGTH_SHORT).show()
        refresh(keep)
    }

    // ---------------- Thùng rác ----------------
    private fun buildTrash() {
        trashRoot.setBackgroundColor(0xFFFFFFFF.toInt())
        trashRoot.visibility = View.GONE
        val col = LinearLayout(act).apply { orientation = LinearLayout.VERTICAL }
        val bar = LinearLayout(act).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10), dp(8), dp(6), dp(8))
        }
        bar.addView(pill("◀ Tệp", 0xFF546E7A.toInt()).apply { setOnClickListener { closeTrash() } },
            LinearLayout.LayoutParams(-2, -2))
        trashTitle.apply {
            setTextColor(0xFF00838F.toInt()); textSize = 15f; typeface = android.graphics.Typeface.DEFAULT_BOLD
            setPadding(dp(14), 0, dp(8), 0)
        }
        bar.addView(trashTitle, LinearLayout.LayoutParams(0, -2, 1f))
        val all = pill("Xoá tất cả", 0xFFD32F2F.toInt()).apply { setOnClickListener { confirmEmptyAll() } }
        emptyAllBtn = all
        bar.addView(all, LinearLayout.LayoutParams(-2, -2))
        col.addView(bar, LinearLayout.LayoutParams(-1, -2))
        trashList.apply {
            adapter = trashAdapter
            divider = android.graphics.drawable.ColorDrawable(0x00000000)
            dividerHeight = dp(4)
            setPadding(dp(10), dp(6), dp(10), dp(6)); clipToPadding = false
            isFocusable = false; isFocusableInTouchMode = false
            setOnItemClickListener { _, _, pos, _ -> trashSel = pos; trashAdapter.notifyDataSetChanged() }
        }
        col.addView(trashList, LinearLayout.LayoutParams(-1, 0, 1f))
        trashRoot.addView(col, FrameLayout.LayoutParams(-1, -1))
        trashEmpty.apply {
            text = "Thùng rác trống.\nTệp bị xoá sẽ nằm ở đây để khôi phục."
            setTextColor(0xFF78909C.toInt()); textSize = 18f; gravity = Gravity.CENTER
        }
        trashRoot.addView(trashEmpty, FrameLayout.LayoutParams(-1, -1))
        view.addView(trashRoot, FrameLayout.LayoutParams(-1, -1))
    }

    private val trashAdapter = object : BaseAdapter() {
        override fun getCount() = trashItems.size
        override fun getItem(i: Int) = trashItems[i]
        override fun getItemId(i: Int) = i.toLong()
        override fun getView(i: Int, cv: View?, parent: ViewGroup?): View {
            val row = (cv as? LinearLayout) ?: LinearLayout(act).apply {
                orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(18), dp(10), dp(6), dp(10))
                val txt = LinearLayout(act).apply {
                    orientation = LinearLayout.VERTICAL
                    addView(TextView(act).apply {
                        setTextColor(0xFF212121.toInt()); textSize = 17f
                        typeface = android.graphics.Typeface.DEFAULT_BOLD
                        maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.MIDDLE
                    })
                    addView(TextView(act).apply { setTextColor(0xFF546E7A.toInt()); textSize = 13f })
                }
                addView(txt, LinearLayout.LayoutParams(0, -2, 1f))
                addView(pill("Khôi phục", 0xFF00A152.toInt()), LinearLayout.LayoutParams(-2, -2).apply { leftMargin = dp(10) })
            }
            val it = trashItems[i]
            val txt = row.getChildAt(0) as LinearLayout
            val n = it.name
            (txt.getChildAt(0) as TextView).text = if (n.endsWith(".ghichu.html", ignoreCase = true)) "📝 " + n.removeSuffix(".ghichu.html") else (if (n.endsWith(".apk", ignoreCase = true)) "📦 " else "") + n
            val ago = System.currentTimeMillis() - it.file.lastModified()
            (txt.getChildAt(1) as TextView).text = size(it.file.length()) + "  •  " + (if (ago < 60000) "vừa xoá" else "đã xoá " + leftText(ago) + " trước") + "  •  còn " + leftText(FileTrash.remaining(it).coerceAtLeast(0)) + " thì xoá hẳn"
            (row.getChildAt(1) as TextView).setOnClickListener { restoreAt(i) }     // Khôi phục: bên phải mỗi tệp
            row.background = if (i == trashSel) GradientDrawable().apply {
                cornerRadius = dp(8).toFloat(); setColor(0x3300ACC1); setStroke(dp(2), 0xFF00ACC1.toInt())
            } else null
            return row
        }
    }

    init { buildTrash() }          // sau khi trashAdapter đã khởi tạo

    private fun openTrash() { purgeTrash(); inTrash = true; trashSel = 0; trashRoot.visibility = View.VISIBLE; refreshTrash() }

    private fun closeTrash() {
        inTrash = false; trashRoot.visibility = View.GONE
        refresh(items.getOrNull(sel)?.name)                // tệp vừa khôi phục hiện lại ở danh sách
    }

    private fun refreshTrash() {
        trashItems = try { FileTrash.list(act) } catch (e: Exception) { emptyList() }
        trashSel = trashSel.coerceIn(0, (trashItems.size - 1).coerceAtLeast(0))
        trashTitle.text = "THÙNG RÁC: ${trashItems.size}  (tự xoá hẳn sau 30 ngày)"
        trashEmpty.visibility = if (trashItems.isEmpty()) View.VISIBLE else View.GONE
        emptyAllBtn?.alpha = if (trashItems.isEmpty()) 0.4f else 1f
        trashAdapter.notifyDataSetChanged()
        if (trashItems.isNotEmpty()) trashList.setSelection(trashSel)
    }

    private fun restoreAt(i: Int) {
        val it = trashItems.getOrNull(i) ?: return
        val back = FileTrash.restore(act, it)
        if (back != null) Toast.makeText(act, "Đã khôi phục: " + back.name, Toast.LENGTH_SHORT).show()
        else Toast.makeText(act, "Không khôi phục được tệp này", Toast.LENGTH_SHORT).show()
        refreshTrash()
    }

    private fun confirmEmptyAll() {
        if (trashItems.isEmpty()) { Toast.makeText(act, "Thùng rác đang trống", Toast.LENGTH_SHORT).show(); return }
        android.app.AlertDialog.Builder(act)
            .setTitle("Xoá tất cả?")
            .setMessage("Xoá hẳn ${trashItems.size} tệp trong thùng rác khỏi máy. Không thể khôi phục lại.")
            .setPositiveButton("Xoá tất cả") { _, _ ->
                val n = FileTrash.emptyAll(act)
                Toast.makeText(act, "Đã xoá hẳn $n tệp", Toast.LENGTH_SHORT).show()
                refreshTrash()
            }
            .setNegativeButton("Huỷ", null)
            .create().also { showImmersiveDialog(it) }
    }

    /** Nút Thoát/Back: đang ở thùng rác thì đóng thùng rác trước. true = đã xử lý. */
    fun onBack(): Boolean { if (!inTrash) return false; closeTrash(); return true }

    private fun isNote(f: File) = f.name.endsWith(".ghichu.html", ignoreCase = true)

    private fun isZip(f: File) = f.name.endsWith(".zip", ignoreCase = true)

    /** Nhấn giữ tệp .zip 1 giây thì tự giải nén. Trả false để cú chạm vẫn cuộn/bấm bình thường. */
    private fun attachLongPress(row: View, pos: Int) {
        var sx = 0f; var sy = 0f
        val fire = Runnable {
            longFired = true
            items.getOrNull(pos)?.let { extractZip(it) }
        }
        row.setOnTouchListener { _, ev ->
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> { sx = ev.rawX; sy = ev.rawY; longFired = false; ui.postDelayed(fire, ZIP_HOLD_MS) }
                MotionEvent.ACTION_MOVE -> if (Math.abs(ev.rawX - sx) > dp(12) || Math.abs(ev.rawY - sy) > dp(12)) ui.removeCallbacks(fire)
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> ui.removeCallbacks(fire)
            }
            false
        }
    }

    /** Giải nén mọi tệp trong .zip ra cùng thư mục (danh sách Tệp phẳng nên bỏ cấu trúc thư mục con). Giữ nguyên tệp .zip. */
    private fun extractZip(zip: File) {
        if (extracting) { Toast.makeText(act, "Đang giải nén, đợi một chút", Toast.LENGTH_SHORT).show(); return }
        if (!zip.isFile) { refresh(); return }
        extracting = true
        Toast.makeText(act, "Đang giải nén: " + zip.name, Toast.LENGTH_SHORT).show()
        val dir = zip.parentFile ?: run { extracting = false; return }
        Thread {
            var count = 0
            var err: String? = null
            var firstName: String? = null
            try {
                ZipInputStream(java.io.BufferedInputStream(java.io.FileInputStream(zip))).use { zin ->
                    while (true) {
                        val e = zin.nextEntry ?: break
                        if (e.isDirectory) { zin.closeEntry(); continue }
                        var base = e.name.replace('\\', '/').substringAfterLast('/')
                        if (base.isEmpty() || base.startsWith("._") || e.name.startsWith("__MACOSX")) { zin.closeEntry(); continue }
                        base = base.map { if (it in "\\/:*?\"<>|") '_' else it }.joinToString("")
                        var out = File(dir, base)
                        if (out.exists()) {
                            val dot = base.lastIndexOf('.')
                            val stem = if (dot > 0) base.substring(0, dot) else base
                            val ext = if (dot > 0) base.substring(dot) else ""
                            var n = 1
                            while (out.exists()) { out = File(dir, "$stem ($n)$ext"); n++ }
                        }
                        FileOutputStream(out).use { fo ->
                            val buf = ByteArray(65536)
                            while (true) { val r = zin.read(buf); if (r < 0) break; fo.write(buf, 0, r) }
                        }
                        out.setLastModified(System.currentTimeMillis())
                        if (firstName == null) firstName = out.name
                        count++
                        zin.closeEntry()
                    }
                }
            } catch (e: Throwable) { err = e.message ?: e.javaClass.simpleName }
            ui.post {
                extracting = false
                if (err != null) Toast.makeText(act, "Giải nén lỗi: $err" + (if (count > 0) " (đã ra $count tệp)" else ""), Toast.LENGTH_LONG).show()
                else if (count == 0) Toast.makeText(act, "Tệp .zip trống", Toast.LENGTH_SHORT).show()
                else Toast.makeText(act, "Đã giải nén $count tệp ra trang Tệp", Toast.LENGTH_LONG).show()
                refresh(firstName ?: items.getOrNull(sel)?.name)
            }
        }.start()
    }

    private fun isApk(f: File) = f.name.endsWith(".apk", ignoreCase = true)

    private fun size(b: Long): String = when {
        b >= 1024L * 1024 * 1024 -> String.format("%.1f GB", b / 1073741824.0)
        b >= 1024L * 1024 -> String.format("%.1f MB", b / 1048576.0)
        b >= 1024 -> (b / 1024).toString() + " KB"
        else -> "$b B"
    }

    private fun leftText(ms: Long): String {
        val min = ms / 60000
        return when {
            min >= 2 * 24 * 60 -> (min / (24 * 60)).toString() + " ngày"
            min >= 120 -> (min / 60).toString() + " giờ"
            else -> "$min phút"
        }
    }

    /** Đổi cài đặt thời gian xoá chung: [step] = +1 / -1 (xoay vòng). */
    private fun cycleKeep(step: Int) {
        val n = FileKeep.OPTIONS.size
        val i = (FileKeep.indexOf(FileKeep.current(act)) + step + n) % n
        FileKeep.set(act, FileKeep.OPTIONS[i].second)
        Toast.makeText(act, "Xoá tệp sau: " + FileKeep.OPTIONS[i].first, Toast.LENGTH_SHORT).show()
        refresh(items.getOrNull(sel)?.name)
    }

    /** Hộp thoại chọn thời gian xoá chung cho tất cả tệp. */
    private fun chooseKeep() {
        val labels = FileKeep.OPTIONS.map { it.first }.toTypedArray()
        android.app.AlertDialog.Builder(act)
            .setTitle("Chuyển tất cả tệp vào thùng rác sau bao lâu?")
            .setSingleChoiceItems(labels, FileKeep.indexOf(FileKeep.current(act))) { d, which ->
                FileKeep.set(act, FileKeep.OPTIONS[which].second)
                d.dismiss()
                refresh(items.getOrNull(sel)?.name)
            }
            .setNegativeButton("Đóng", null)
            .create().also { showImmersiveDialog(it) }      // không làm hiện thanh trạng thái / đa nhiệm
    }

    private fun describe(f: File, apk: Boolean): CharSequence {
        val rem = FileKeep.remaining(act, f)
        val left = rem ?: Long.MAX_VALUE
        val t = when {
            rem == null -> "giữ vĩnh viễn"
            left <= 60000 -> "sắp vào thùng rác"
            else -> "còn " + leftText(left) + " trước khi vào thùng rác"
        }
        val sb = SpannableStringBuilder(size(f.length()) + "  •  ")
        val a = sb.length
        sb.append(t)
        if (rem == null) sb.setSpan(ForegroundColorSpan(0xFF00A152.toInt()), a, sb.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        if (left < 10 * 60000) sb.setSpan(ForegroundColorSpan(0xFFE65100.toInt()), a, sb.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)   // sắp hết hạn: vàng
        if (apk) {
            sb.append("  •  ")
            val b = sb.length
            sb.append("OK để cài đặt")
            sb.setSpan(ForegroundColorSpan(0xFF00A152.toInt()), b, sb.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        if (isNote(f)) {
            sb.append("  •  ")
            val b = sb.length
            sb.append("OK để mở ghi chú")
            sb.setSpan(ForegroundColorSpan(0xFF00A152.toInt()), b, sb.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        if (f.name.endsWith(".ipynb", ignoreCase = true)) {
            sb.append("  •  ")
            val b = sb.length
            sb.append("OK để mở trong Colab")
            sb.setSpan(ForegroundColorSpan(0xFF00A152.toInt()), b, sb.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        if (isZip(f)) {
            sb.append("  •  ")
            val b = sb.length
            sb.append("Nhấn giữ 1 giây để giải nén")
            sb.setSpan(ForegroundColorSpan(0xFF00A152.toInt()), b, sb.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        return sb
    }

    private fun updateHeader() {
        header.text = "TỔNG TỆP: ${items.size}"
        val tc = try { FileTrash.count(act) } catch (e: Exception) { 0 }
        trashBtn.text = "🗑 Thùng rác" + (if (tc > 0) " ($tc)" else "")
        settingBtn.text = "⚙  Cài đặt thời gian xoá: " + FileKeep.label(FileKeep.current(act)) + "   (◀ ▶ để đổi)"
    }

    /** Nạp lại danh sách (mới nhất ở trên); giữ chọn đúng tệp [keep] nếu còn. */
    fun refresh(keep: String? = null) {
        items = try { source() } catch (e: Exception) { emptyList() }
        val at = if (keep != null) items.indexOfFirst { it.name == keep } else -1
        sel = if (at >= 0) at else sel.coerceIn(0, (items.size - 1).coerceAtLeast(0))
        updateHeader()
        empty.visibility = if (items.isEmpty()) View.VISIBLE else View.GONE
        adapter.notifyDataSetChanged()
        if (items.isNotEmpty()) list.setSelection(sel)
        if (inTrash) refreshTrash()
    }

    /** Mở màn hình và chọn sẵn tệp [name] (tệp .apk vừa nhận). */
    fun highlight(name: String) { if (inTrash) { inTrash = false; trashRoot.visibility = View.GONE }; refresh(name) }

    fun home() { if (inTrash) { inTrash = false; trashRoot.visibility = View.GONE }; sel = 0; refresh(); }

    /** Dọn thùng rác (tệp quá 30 ngày): chỉ chạy khi mở trang Tệp hoặc bấm vào thùng rác, KHÔNG chạy nền. */
    private fun purgeTrash() { try { FileTrash.purgeOld(act) } catch (e: Exception) { } }

    fun onResume() { purgeTrash(); refresh(items.getOrNull(sel)?.name); ui.removeCallbacks(tick); ui.postDelayed(tick, 30000) }
    fun onPause() { ui.removeCallbacks(tick) }
    fun destroy() { ui.removeCallbacks(tick) }

    /** Phím điều khiển (remote điện thoại / bàn phím). true = đã xử lý. */
    fun onKey(k: String): Boolean {
        if (inTrash) {                        // thùng rác: ▲▼ chọn tệp, OK khôi phục tệp đang chọn
            when (k) {
                "up" -> if (trashSel > 0) { trashSel--; trashAdapter.notifyDataSetChanged(); trashList.setSelection(trashSel) }
                "down" -> if (trashSel < trashItems.size - 1) { trashSel++; trashAdapter.notifyDataSetChanged(); trashList.setSelection(trashSel) }
                "ok" -> restoreAt(trashSel)
                "left", "right" -> { }
                else -> return false
            }
            return true
        }
        when (k) {
            "up" -> { if (sel > 0) { sel--; adapter.notifyDataSetChanged(); list.setSelection(sel); updateHeader() } }
            "down" -> {
                if (items.isNotEmpty() && sel < items.size - 1) { sel++; adapter.notifyDataSetChanged(); list.setSelection(sel); updateHeader() }
                else onExitDown()
            }
            "left" -> cycleKeep(-1)
            "right" -> cycleKeep(+1)
            "ok" -> open(sel)
            else -> return false
        }
        return true
    }

    private fun open(pos: Int) {
        val f = items.getOrNull(pos) ?: return
        if (!f.isFile) { refresh(); return }
        if (isApk(f)) installApk(f)
        else if (isNote(f)) onOpenNote(f)
        else if (f.name.endsWith(".ipynb", ignoreCase = true)) onOpenIpynb(f)
        else openOther(f)
    }

    private fun uriFor(f: File): Uri =
        if (Build.VERSION.SDK_INT >= 24) FileProvider.getUriForFile(act, act.packageName + ".fileprovider", f)
        else Uri.fromFile(f)

    private fun installApk(f: File) {
        // Android 8+: phải bật "Cho phép cài ứng dụng từ nguồn này" cho chính app này trước
        if (Build.VERSION.SDK_INT >= 26 && !act.packageManager.canRequestPackageInstalls()) {
            Toast.makeText(act, "Hãy bật \"Cho phép từ nguồn này\" cho app rồi quay lại bấm cài lại", Toast.LENGTH_LONG).show()
            try {
                act.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + act.packageName))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (e: Exception) { }
            return
        }
        try {
            act.startActivity(Intent(Intent.ACTION_VIEW)
                .setDataAndType(uriFor(f), "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
            Toast.makeText(act, "TV không có trình cài đặt ứng dụng", Toast.LENGTH_LONG).show()
        }
    }

    private fun openOther(f: File) {
        val ext = f.name.substringAfterLast('.', "").lowercase()
        val mime = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "*/*"
        try {
            act.startActivity(Intent(Intent.ACTION_VIEW)
                .setDataAndType(uriFor(f), mime)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
            Toast.makeText(act, "Không có ứng dụng nào mở được tệp này", Toast.LENGTH_SHORT).show()
        }
    }
}

private const val ZIP_HOLD_MS = 1000L
