/** [display name, username base]; used for the TypeScript function and for the SQL of the migration. */
export const USERNAME_CASES: [string, string][] = [
  ['Lê Hoàng Chiến', 'le_hoang_chien'],
  ['Demo User', 'demo_user'],
  ['àáảãạ ăằắẳẵặ', 'aaaaa_aaaaaa'],
  ['âầấẩẫậ èéẻẽẹ', 'aaaaaa_eeeee'],
  ['êềếểễệ ìíỉĩị', 'eeeeee_iiiii'],
  ['òóỏõọ ôồốổỗộ', 'ooooo_oooooo'],
  ['ơờớởỡợ ùúủũụ', 'oooooo_uuuuu'],
  ['ưừứửữự ỳýỷỹỵ', 'uuuuuu_yyyyy'],
  ['ÀÁẢÃẠ ĂẰẮẲẴẶ', 'aaaaa_aaaaaa'],
  ['ƯỪỨỬỮỰ ỲÝỶỸỴ', 'uuuuuu_yyyyy'],
  ['Đỗ Đình Đức', 'do_dinh_duc'],
  ['đđĐĐ', 'dddd'],
  ['Lê Hoàng', 'le_hoang'], // already decomposed
  ['🚀🚀🚀', 'user'],
  ['🚀 Moon 🌕 Boy', 'moon_boy'],
  ['!!! --- ???', 'user'],
  ['李小龙', 'user'],
  ['An', 'user'],
  ['__An__Binh__', 'an_binh'],
  ['a.b-c  d', 'a_b_c_d'],
  ['Nguyễn Trần Bảo Ngọc Phương Anh Thư Quỳnh Như Mai', 'nguyen_tran_bao'], // 50 characters; the cut ends with "_"
  ['x'.repeat(50), 'x'.repeat(16)],
  ['user@example.com', 'user_example_com'],
  ['New', 'new'],
  ['123', '123'],
];
