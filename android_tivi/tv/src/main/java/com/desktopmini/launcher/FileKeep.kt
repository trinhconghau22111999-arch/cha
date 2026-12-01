package com.desktopmini.launcher

import android.content.Context
import java.io.File

/**
 * Thời gian giữ từng tệp trong trang "Tệp". Mặc định mọi tệp là 1 giờ (như trước);
 * người dùng có thể đổi riêng từng tệp: 1 ngày / 3 ngày / 7 ngày / 1 tháng / vĩnh viễn.
 * Thời gian tính từ lúc tệp về (lastModified). Giá trị KEEP_FOREVER = không bao giờ tự xoá.
 */
const val KEEP_FOREVER = -1L

object FileKeep {
    private const val HOUR = 60L * 60 * 1000
    private const val DAY = 24 * HOUR

    /** (nhãn, mili-giây) theo thứ tự xoay vòng. */
    val OPTIONS: List<Pair<String, Long>> = listOf(
        "1 giờ" to HOUR,
        "1 ngày" to DAY,
        "3 ngày" to 3 * DAY,
        "7 ngày" to 7 * DAY,
        "1 tháng" to 30 * DAY,
        "Vĩnh viễn" to KEEP_FOREVER
    )

    const val DEFAULT_MS = HOUR

    private fun prefs(ctx: Context) =
        ctx.applicationContext.getSharedPreferences("file_keep", Context.MODE_PRIVATE)

    fun get(ctx: Context, f: File): Long = prefs(ctx).getLong(f.absolutePath, DEFAULT_MS)

    fun set(ctx: Context, f: File, ms: Long) {
        val e = prefs(ctx).edit()
        if (ms == DEFAULT_MS) e.remove(f.absolutePath) else e.putLong(f.absolutePath, ms)
        e.apply()
    }

    fun clear(ctx: Context, f: File) { prefs(ctx).edit().remove(f.absolutePath).apply() }

    /** Tệp đổi tên/đuôi (vd sửa ảnh): giữ nguyên lựa chọn thời gian giữ. */
    fun move(ctx: Context, from: File, to: File) {
        if (from.absolutePath == to.absolutePath) return
        val ms = get(ctx, from)
        clear(ctx, from)
        set(ctx, to, ms)
    }

    fun label(ms: Long): String = OPTIONS.firstOrNull { it.second == ms }?.first ?: "1 giờ"

    fun indexOf(ms: Long): Int = OPTIONS.indexOfFirst { it.second == ms }.let { if (it < 0) 0 else it }

    /** true nếu tệp đã quá hạn giữ. */
    fun expired(ctx: Context, f: File, now: Long = System.currentTimeMillis()): Boolean {
        val keep = get(ctx, f)
        return keep != KEEP_FOREVER && f.lastModified() < now - keep
    }

    /** Còn bao nhiêu mili-giây trước khi bị xoá; null nếu giữ vĩnh viễn. */
    fun remaining(ctx: Context, f: File, now: Long = System.currentTimeMillis()): Long? {
        val keep = get(ctx, f)
        return if (keep == KEEP_FOREVER) null else keep - (now - f.lastModified())
    }
}
