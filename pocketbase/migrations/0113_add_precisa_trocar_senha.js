// Adiciona a flag `precisa_trocar_senha` em users.
// Ela é marcada pelo hook password_recovery quando uma senha provisória é
// gerada, e limpa quando o próprio usuário salva uma nova senha no app.
// Sem valor gravado = false (o PocketBase trata ausência de bool como false).
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('users')
    if (!col.fields.getByName('precisa_trocar_senha')) {
      col.fields.add(new BoolField({ name: 'precisa_trocar_senha' }))
    }
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('users')
    if (col.fields.getByName('precisa_trocar_senha')) {
      col.fields.removeByName('precisa_trocar_senha')
      app.save(col)
    }
  },
)
