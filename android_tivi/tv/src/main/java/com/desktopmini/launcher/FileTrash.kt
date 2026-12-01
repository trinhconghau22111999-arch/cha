package com.desktopmini.launcher

import android.content.Context
import android.os.Environment
import java.io.File

/**
 * Thùng rác của trang "Tệp". Tệp bị xoá (người dùng bấm "Xoá" hoặc hết hạn giữ tự động xoá) KHÔNG bị mất ngay
 * mà được chuyển vào đây; từ thùng rác có thể "Khôi phục" từng tệp về trang Tệp, hoặc "Xoá tất cả" để xoá hẳn khỏi máy.
 * Thùng rác nằm ngoài thư mục TruyenTep nên không lẫn vào danh sách Tệp. Hai thư mục con: "r" = tệp nhận, "c" = tệp ghi hình
 * (để khôi phục về đúng chỗ cũ).
 */
object FileTrash {
    /** Tệp nằm trong thùng rác quá 30 ngày (tính từ lúc bị xoá) thì tự xoá hẳn. */
    const val KEEP_MS = 30L * 24 * 60 * 60 * 1000

    class Item(val file: File, val kind: String) {
        val name: String get() = file.name
    }

    private fun root(ctx: Context): File {
        val app = ctx.applicationContext
        val d = app.getExternalFilesDir("Trash") ?: File(app.filesDir, "Trash")
        d.mkdirs()
        return d
    }

    private fun trashDir(ctx: Context, kind: String): File = File(root(ctx), kind).also { it.mkdirs() }

    /** Thư mục gốc của tệp trang Tệp: "c" = ghi hình (Movies), còn lại = nhận (Downloads). Cùng quy tắc với TransferHost. */
    private fun originDir(ctx: Context, kind: String): File {
        val app = ctx.applicationContext
        val base = app.getExternalFilesDir(if (kind == "c") Environment.DIRECTORY_MOVIES else Environment.DIRECTORY_DOWNLOADS) ?: app.filesDir
        return File(base, "TruyenTep").also { it.mkdirs() }
    }

    private fun kindOf(ctx: Context, f: File): String = try {
        if (f.parentFile?.canonicalPath == originDir(ctx, "c").canonicalPath) "c" else "r"
    } catch (e: Exception) { "r" }

    private fun uniqueIn(dir: File, name: String): File {
        var out = File(dir, name)
        if (!out.exists()) return out
        val dot = name.lastIndexOf('.')
        val stem = if (dot > 0) name.substring(0, dot) else name
        val ext = if (dot > 0) name.substring(dot) else ""
        var n = 1
        while (out.exists()) { out = File(dir, "$stem ($n)$ext"); n++ }
        return out
    }

    private fun move(src: File, dest: File): Boolean {
        if (src.renameTo(dest)) return true
        return try {                                   // khác ổ đĩa: sao chép rồi xoá bản gốc
            src.copyTo(dest, overwrite = false)
            if (src.delete()) true else { dest.delete(); false }
        } catch (e: Exception) { try { dest.delete() } catch (x: Exception) { }; false }
    }

    /** Chuyển tệp [f] vào thùng rác. Thời gian sửa đổi của tệp trong thùng rác = lúc bị xoá. */
    @Synchronized
    fun trash(ctx: Context, f: File): Boolean {
        if (!f.isFile) return false
        val dest = uniqueIn(trashDir(ctx, kindOf(ctx, f)), f.name)
        if (!move(f, dest)) return false
        dest.setLastModified(System.currentTimeMillis())
        return true
    }

    /** Tệp trong thùng rác, mới xoá nhất ở trên. */
    @Synchronized
    fun list(ctx: Context): List<Item> {
        val out = ArrayList<Item>()
        for (kind in listOf("r", "c")) trashDir(ctx, kind).listFiles()?.forEach { if (it.isFile) out.add(Item(it, kind)) }
        return out.sortedByDescending { it.file.lastModified() }
    }

    @Synchronized
    fun count(ctx: Context): Int = list(ctx).size

    /** Khôi phục tệp về trang Tệp. Đặt lại thời gian sửa đổi = bây giờ để không bị xoá tự động ngay. Trả về tệp mới, null nếu lỗi. */
    @Synchronized
    fun restore(ctx: Context, item: Item): File? {
        if (!item.file.isFile) return null
        val dest = uniqueIn(originDir(ctx, item.kind), item.name)
        if (!move(item.file, dest)) return null
        dest.setLastModified(System.currentTimeMillis())
        return dest
    }

    /** Xoá hẳn tệp trong thùng rác đã quá [KEEP_MS]. Trả về số tệp đã xoá. */
    @Synchronized
    fun purgeOld(ctx: Context, now: Long = System.currentTimeMillis()): Int {
        var n = 0
        for (it in list(ctx)) { try { if (it.file.lastModified() < now - KEEP_MS && it.file.delete()) n++ } catch (e: Exception) { } }
        return n
    }

    /** Còn bao nhiêu mili-giây trước khi tệp trong thùng rác bị xoá hẳn. */
    fun remaining(item: Item, now: Long = System.currentTimeMillis()): Long = KEEP_MS - (now - item.file.lastModified())

    /** Xoá hẳn mọi tệp trong thùng rác khỏi máy. Trả về số tệp đã xoá. */
    @Synchronized
    fun emptyAll(ctx: Context): Int {
        var n = 0
        for (it in list(ctx)) { try { if (it.file.delete()) n++ } catch (e: Exception) { } }
        return n
    }
}
