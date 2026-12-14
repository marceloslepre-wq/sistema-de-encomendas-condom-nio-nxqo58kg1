// Recuperação de acesso: gera uma senha provisória para o e-mail informado e
// envia por e-mail. Se o e-mail não estiver cadastrado, responde com o MESMO
// JSON de sucesso (não revela se a conta existe — evita enumeração).
// Ao usar a senha provisória, o campo precisa_trocar_senha fica marcado e o
// app direciona direto para a edição do usuário, até trocar a senha.
routerAdd('POST', '/backend/v1/password-recovery', (e) => {
  const info = e.requestInfo()
  const body = (info && info.body) || {}
  const email = String(body.email || '')
    .trim()
    .toLowerCase()

  if (!email) {
    return e.json(400, { error: 'E-mail é obrigatório' })
  }

  const senderAddress =
    ($app.settings().meta && $app.settings().meta.senderAddress) || 'no-reply@condpack.com'
  const senderName = ($app.settings().meta && $app.settings().meta.senderName) || 'CondPack'

  try {
    const user = $app.findAuthRecordByEmail('users', email)
    const provisional = $security.randomString(10)

    user.setPassword(provisional)
    user.set('precisa_trocar_senha', true)
    $app.save(user)

    const message = new MailerMessage({
      from: { address: senderAddress, name: senderName },
      to: [{ address: user.emailString() }],
      subject: 'CondPack - Recuperação de acesso (senha provisória)',
      html:
        '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1f2937;">' +
        '<h2 style="color:#0d2a58;">Recuperação de acesso</h2>' +
        '<p>Olá,</p>' +
        '<p>Recebemos um pedido de recuperação de acesso para a sua conta no CondPack. ' +
        'Use a senha provisória abaixo para entrar no sistema:</p>' +
        '<div style="background:#f4f4f5;border-radius:8px;padding:16px;text-align:center;margin:20px 0;">' +
        '<span style="font-size:24px;letter-spacing:2px;font-weight:bold;">' +
        provisional +
        '</span></div>' +
        '<p><strong>Importante:</strong> assim que entrar, o sistema vai levar você direto para a ' +
        'edição do seu usuário, onde deverá cadastrar uma nova senha. Ela substitui a provisória ' +
        'em definitivo.</p>' +
        '<p>Se você não pediu esta recuperação, ignore este e-mail e sua senha continua a mesma.</p>' +
        '<p>Atenciosamente,<br>Equipe CondPack</p>' +
        '</div>',
    })
    $app.newMailClient().send(message)

    $app
      .logger()
      .info('password-recovery: senha provisória gerada e e-mail enviado', 'email', email)

    return e.json(200, { success: true })
  } catch (err) {
    // E-mail não cadastrado (ou falha pontual): resposta idêntica, sem revelar
    // se a conta existe.
    $app
      .logger()
      .warn('password-recovery: pedido sem conta correspondente (resposta neutra)', 'email', email)
    return e.json(200, { success: true })
  }
})
