// Một số bản ghi dùng mã loại làm tên. Khi đó hiển thị tên loại tiếng Việt.
export function displayName(rawName, rawType, typeName) {
  const name = typeof rawName === 'string' ? rawName.trim() : ''
  const type = typeof rawType === 'string' ? rawType.trim() : ''
  return name && name.toLowerCase() !== type.toLowerCase() ? name : typeName(type)
}
