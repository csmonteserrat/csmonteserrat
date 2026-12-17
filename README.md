# Acompanhamento Odontológico · versão 2.71

Ferramenta estática para leitura de relatórios do CELK e consolidados do Metabase, com organização mensal e quadrimestral dos indicadores municipais, federais e 2I de gestantes.

## No celular

- Abaixo de 760 px de largura o app troca a barra lateral por uma barra de navegação embaixo (Início, Gestantes, PSE, Indicadores e Mais) e mostra o cabeçalho numa linha: título, chip do período e menu ⋮ (Importar, Backup, Buscar).
- O período (ano, quadrimestre, mês e unidade) abre numa folha que sobe de baixo. No Início aparece "Precisa de atenção" (gestantes no 3º trimestre sem atendimento e vínculos a definir no PSE).
- Abas ficam presas no topo e rolam para o lado; tabelas do PSE viram cartões; botões têm pelo menos 40–44 px.
- As gavetas ocupam a tela toda, com "Registrar" e a ação principal presos no rodapé.
- No computador nada muda.

## Privacidade e funcionamento

- A leitura de PDF/CSV, os cálculos e a geração dos painéis acontecem no navegador.
- Os arquivos importados não são enviados ao GitHub, ao Render ou a uma API.
- **Os dados ficam salvos neste navegador** (IndexedDB) e voltam quando você reabre o app, a partir da versão 2.13. O salvamento pode ser desligado em Configurações → Privacidade e salvamento. Ele vale só para este computador e este perfil de navegador. A amostra bruta dos arquivos importados (linhas originais, com nomes) não é gravada: só existe enquanto a aba está aberta.
- **Para levar os dados a outro computador, exporte um backup.** O ícone no topo e o texto ao lado do contador de snapshots mostram quando foi a última gravação no navegador e o último backup exportado.
- **Leitor de Exames:** o exame aberto fica só na memória da aba do navegador. Não vai para o IndexedDB, para o backup nem para a internet, e é apagado ao fechar o exame ou sair da aba.
- **"Limpar dados do navegador"** apaga tudo o que o app guardou neste navegador. Antes, pergunta se você quer salvar um backup. Em computador compartilhado, use essa opção ao terminar.

O projeto não possui backend, banco de dados remoto ou serviço de telemetria. O PDF.js necessário para ler os relatórios já está incluído em `assets/`.

## Prioridade das fontes

- Quando houver dados do CELK para o mês, eles são usados no cálculo.
- O consolidado do Metabase permanece como referência de conferência.
- Divergências entre CELK e Metabase aparecem no Diagnóstico.
- O Metabase só fornece o resultado ativo quando não há relatório CELK aplicável para aquela competência.

## Indicadores municipais e federais

- As páginas **Municipal** (M1–M5) e **Federal** (B1–B6) mostram o quadrimestre numa matriz: uma linha por indicador, os 4 meses, o resultado do quadrimestre e o que falta. Clicar numa linha abre a gaveta com a conta, o mês a mês e o que entrou no numerador e no denominador.
- **Municipal: IMAPS da Saúde Bucal**, com a mesma conta da aba Saúde Bucal do chamada-monte-serrat, que bate com o painel Monitora APS. Metas, cortes e pesos da regra PORTARIA_2026_S2 da planilha "Como é calculado o IMAPS" da SMS.
  - O resultado do quadrimestre é o numerador dos 4 meses ÷ o denominador do quadrimestre (para M1 e M3, o do último mês do quadrimestre com valor confirmado). Não é a média dos meses.
  - M1: pessoas com primeira consulta; cada pessoa conta uma vez com o mesmo dentista em 12 meses, contados da conclusão do tratamento ou, sem conclusão, da primeira consulta. M2: lançamentos de tratamento concluído ÷ pessoas do M1. M3: cada criança de 6 a 12 anos uma vez no quadrimestre, em atividade com a prática "Escovação dental supervisionada". M4: preventivos ÷ lista da Nota B5, sem a "Orientação em higiene bucal" do CELK. M5: ART ÷ restaurações mais ART.
  - Corte e meta: M1 2% e 4%, M2 25% e 50%, M3 10% e 20%, M4 20% e 40%, M5 4% e 8%, M6 vínculo 30% e 100%, M7 SUS como Escola 30% e 100% (peso 0,5), M8 Bolsa Família 40% e 80%. Pontos: o peso inteiro na meta, resultado ÷ meta × peso entre o corte e a meta, 0 abaixo do corte. IMAPS = soma dos pontos ÷ soma dos pesos considerados × 100; o mínimo para o incentivo é 65.
  - Vínculo, SUS como Escola e Bolsa Família são informados por quadrimestre no card do IMAPS. M1, M3 e vínculo ficam fora da conta até ter o número; SUS como Escola e Bolsa Família sem valor contam 0.
  - No recorte do mês, M1 e M3 usam ¼ da meta e do corte do quadrimestre.
- **Subabas da Saúde Bucal** na página Municipal, as mesmas do chamada-monte-serrat (cada uma com "Como é calculado"):
  - **Indicadores**: o card do IMAPS e a matriz do quadrimestre.
  - **Fechamento previsto**: IMAPS e cada indicador previstos para o fim do quadrimestre, com a faixa provável e a chance de chegar na meta e no mínimo de 65. Conta o que já está lançado e, para cada semana que falta, sorteia uma das semanas inteiras já trabalhadas (as mais recentes pesam mais), 2.000 vezes.
  - **Ritmo semanal**: o lançado em cada semana, o previsto para as que faltam e quanto precisaria por semana para chegar na meta.
  - **Tratamentos abertos**: quem teve primeira consulta nos 12 meses e ainda não tem tratamento concluído lançado, com dentista, última visita, último procedimento e a pista (pode ter terminado sem lançar, só veio na primeira consulta, sem vir há mais de 90 dias). Os nomes ficam só no app.
  - **Simulador**: quantidades a mais até o fim do quadrimestre e como o IMAPS previsto muda.
  - **Acerto da previsão**: quanto a previsão errou nos quadrimestres inteiros já importados, no mesmo ponto do quadrimestre. Desse teste sai o fator da faixa provável.
  - **Quadrimestres**: o acumulado deste quadrimestre, semana a semana, sobre o dos anteriores.
  - Feriados nacionais e de Florianópolis entram sozinhos; pontos facultativos e outros dias sem atendimento são informados em **Informar números**. A previsão usa a produção de cada dia, guardada na importação do Procedimentos Detalhado a partir da versão 2.70: arquivos importados antes precisam ser importados de novo.
- **Federal**: B1 e B4 pela média dos 4 meses (mês sem dado conta como 0%); os demais somando numeradores e denominadores dos meses com dado. É um cálculo de conveniência, porque as Notas não definem como consolidar o quadrimestre.
- B1, B2, B4, B5 e B6 usam os mesmos números de M1, M2, M3, M4 e M5; muda só a faixa. M4 e B5 usam no denominador a lista de 28 códigos SIGTAP da Nota B5. B3 usa a lista de códigos da Nota B3.
- Na página Federal, "Para subir de faixa" mostra quantos procedimentos faltam para a próxima faixa. Na B3 (exodontia), a ferramenta nunca recomenda produzir exodontias: mostra quanto o restante da produção precisaria crescer.

## Procedimentos

- **Individuais**: número de procedimentos, pacientes atendidos, dias de atendimento e procedimentos por atendimento; "O que foi feito" por categoria clínica (Preventivos, Periodontia, Restauradores, Endodontia, Cirurgia e Outros), com nome, SIGTAP e em que indicador cada procedimento entra; mês a mês e por dentista (clicar filtra); pacientes por mês, quantas vezes cada um veio, idade e sexo. Clicar num procedimento abre a gaveta com mês a mês, dentista, idade e sexo.
- **Atividades coletivas**: atividades, participantes, crianças que entram em M3/B4 e crianças com avaliação alterada; cada atividade mostra quantos ficaram fora da faixa de 6 a 12 anos (até a véspera de completar 13) e, na gaveta, a lista de quem teve avaliação alterada (o backup analítico não leva os nomes).
- Período: mês, quadrimestre ou ano, a partir do filtro do topo. Filtros de dentista, idade e sexo.
- **Um relatório por dentista:** o Procedimentos Detalhado pode vir em um arquivo por dentista (ou por grupo de dentistas) da mesma unidade. No mesmo mês, arquivos de dentistas diferentes **se somam**. Quando dois arquivos trazem o mesmo dentista no mesmo mês (por exemplo, um geral e um individual), vale só um, o que cobre mais dias do mês, para não contar duas vezes; a gaveta do arquivo mostra em quais meses ele ficou de fora e qual arquivo vale. O mesmo paciente atendido no mesmo dia por dois dentistas conta 1 dia de atendimento.

### Análise estatística (aba da página Análise)

- **Pessoas (prontuário)**, a base principal desde a 2.55: uma linha por pessoa, juntando tudo o que o app sabe dela (CELK, gestantes, PSE, escovações, listas do Metabase, Condições de saúde, Classificação de Risco e contatos da busca ativa). Entra todo mundo que você importou, inclusive quem só foi atendido no CELK há mais de 2 anos. Cada variável usa a data do próprio acontecimento (atendimento, avaliação, escovação, contato). Vazio quer dizer "não sabemos", nunca "Não".
- Período: Mês, Quadrimestre, Ano ou **Todos os anos** (do mês mais antigo importado até hoje).
- Bases por acontecimento, como antes: **pacientes da produção** (Procedimentos Detalhado), **gestantes** (Monitora APS, lista mais recente; sem data, então o período não se aplica), **crianças das escovações** (uma linha por participação; conta todos e avisa quantos estão fora da faixa de 6 a 12 anos de M3/B4) e **crianças do PSE** (uma linha por avaliação).
- Variáveis dos pacientes: sexo, faixa etária, idade, dentista principal, mais de um dentista, mês e quadrimestre de entrada, 1ª consulta, concluiu (só quem teve 1ª consulta), concluiu no mesmo dia (só quem concluiu), voltou, urgência, preventivo, restauração, exodontia, periodontia, ART, voltou no quadrimestre seguinte, dias de atendimento, nº de procedimentos, dias até a conclusão, nº de dentistas e "Teve o procedimento…" (qualquer procedimento vira Sim/Não).
- Testes: qui-quadrado (ou Fisher), intervalo de confiança de Wilson, duas proporções (z ou Fisher), tendência de Cochran-Armitage, Mann-Whitney/Kruskal-Wallis, Spearman e **regressão logística** (razão de chances ajustada e "sozinho", IC de Wald, R² de McFadden, aviso de poucos casos por coeficiente e de categoria instável).
- **Rodar todas as análises** (primeira opção de "O que você quer saber"): cruza cada variável da base com todas as outras, com o teste certo para cada par (qui-quadrado ou Fisher, Mann-Whitney ou Kruskal-Wallis, Spearman), e mostra só as relações que continuam significativas depois da correção pelo número de testes (Benjamini-Hochberg, 5% de falsas descobertas), da mais forte para a mais fraca, com uma frase que explica cada uma. "Abrir" leva o par para o teste normal. Ficam à parte as de força desprezível, as "no limite" (p < 0,05 só sem a correção), as de mesma informação (uma variável vem da outra, como idade × faixa etária) e os pares que não deu para testar. **Focar numa variável** (opcional) mostra só o que tem relação com ela. "Baixar lista de todos os pares" gera o CSV com todos os testes. "Teve o procedimento…", "Está na lista de…" e "Tem o critério…" não entram.
- É possível juntar categorias e analisar só um subgrupo. Com menos de 20 pessoas (30 na regressão) o teste não roda.
- **Baixar dados para análise** gera o CSV (separado por ";", UTF-8) com as variáveis do período e subgrupo da tela, mais um script R com o dicionário das variáveis e o código que refaz o teste. Por padrão, o nome dos dentistas vira Dentista A, B, C…
- A explicação de cada variável (de que coluna do relatório vem e como é calculada) está em [docs/analise-estatistica-variaveis.md](docs/analise-estatistica-variaveis.md).
- Arquivos importados antes da versão 2.28 não têm os dados por pessoa: importe de novo para que entrem na análise.

### Relatório em PDF (página Análise)

- O botão **Relatório em PDF** (no topo da página Análise, ou o ícone da impressora quando a Análise está aberta) abre uma **prévia em folhas A4**. **Salvar PDF** chama a impressão do navegador: escolha "Salvar como PDF" como destino. O arquivo já sai com o nome `Relatorio-Analise-<período>-<unidade>`.
- Usa o período e os filtros da página Análise (mês, quadrimestre ou ano; dentista, idade e sexo).
- O que entra, marcado na prévia:
  - **Procedimentos individuais**: capa, 6 indicadores com a comparação com o período anterior (▲/▼, só quando os dois períodos têm o mesmo número de meses com relatório), **Destaques** escritos automaticamente, rosca do que foi feito, colunas mês a mês, procedimentos por categoria clínica (SIGTAP e em que indicador entra), por dentista e pacientes (tabela por mês com barras, quantas vezes cada um veio, idade e sexo).
  - **Atividades coletivas**: indicadores, mês a mês, quem participou e a lista das atividades (sem o nome dos participantes).
  - **Análise estatística**: o resultado do teste montado na aba Análise estatística (veredito, números, gráfico e "Como ler").
  - **Esconder nome dos dentistas**: vira Dentista A, B, C… no relatório inteiro, inclusive no resultado da estatística.
- Os blocos são distribuídos nas folhas sozinhos, com "Página X de Y", cabeçalho e rodapé. Seção nova só começa em outra folha quando a atual já passou da metade.
- Nada sai do computador: o PDF é gerado pelo próprio navegador. O relatório não leva nome de paciente nem de participante, só contagens.

### Relatório em PDF da Saúde Bucal (página Municipal)

- O botão **Relatório em PDF** nas subabas da Saúde Bucal abre a mesma prévia em folhas A4, com o quadrimestre e a unidade escolhidos no topo. O arquivo sai com o nome `Relatorio-SaudeBucal-<ano>-Q<n>-<unidade>`.
- Sempre entram o **resumo** (IMAPS hoje, previsto, chance de 65 ou mais, tratamentos abertos e uma leitura rápida) e **os 8 indicadores** (régua de cada um na proporção da meta, com o previsto e a faixa provável). Marcados na prévia: **ritmo semanal**, **tratamentos abertos** por dentista e tempo desde a primeira consulta, **quadrimestres comparados** e **quanto confiar na previsão**. **Esconder nome dos dentistas** também vale aqui.
- Os gráficos se leem em preto e branco. O relatório não leva nome nem dado de paciente.

## PSE (avaliações nas escolas)

- Importa o CSV exportado da ferramenta de avaliação do PSE (Nome, Escola, Ano, Turma, Nascimento, CPF, Status Bucal, Lesões cariosas cavitadas, Necessidade de exodontia, Risco, Conduta, ART…). Os arquivos se somam: cada importação vira uma campanha, e a mesma criança é reconhecida pelo CPF ou por nome + nascimento. Só fica de fora quem está pendente no Status Bucal e no Status ART; preenchida em uma das duas, a criança entra. A data da avaliação vem do "Editado por … em".
- **TCLE do ART:** o CSV novo traz a coluna "TCLE (ART)" com Autorizou, Não autorizou ou Não devolvido, e o app conta as três situações no resumo do ART, por turma e na gaveta da criança. O CSV antigo ("TCLE assinado (ART)" com Sim/Não) continua sendo lido: Sim vale como autorizado.
- **Panorama**: todas as avaliações do período escolhido, de qualquer CS (avaliadas, risco alto, dor, lesões cavitadas, exodontia, dentes de ART, risco por turma). Crianças que participaram só da ação ou avaliação de ART (parte bucal pendente ou vazia e Status ART preenchido) ficam fora dos gráficos de risco e aparecem no card "Só ação de ART", por turma.
- **Meus alunos**: você marca quem é da sua área adscrita. Só eles vão para o **Acompanhamento** (A contatar, Em contato, Agendada, Atendida), com WhatsApp, bilhete pela escola, busca ativa, agendamento e notas.
- **Cruzamento com o CELK**, só com dado igual: atividade coletiva (Relação das Atividades em Grupo) por CPF ou nome + nascimento, trazendo CPF, CNS e sexo; produção (Procedimentos Detalhado) por nome igual e idade no atendimento igual à calculada pelo nascimento, trazendo o prontuário e todos os atendimentos. Nome ou nascimento diferente, idade que não confere ou dois prontuários com o mesmo nome ficam em **Vínculos a definir**. Quando aparece atendimento no prontuário depois da avaliação, a criança vira "Atendida" sozinha. Um dia só com orientação de higiene bucal + aplicação tópica de flúor (mesmo registrado como atendimento ou urgência) é o lançamento do flúor feito na escola e não conta. A fila de acompanhamento filtra por uma ou mais equipes.
- A gaveta da criança tem Acompanhamento (registros feitos por você podem ser removidos, com desfazer), Histórico (todos os atendimentos do prontuário com os procedimentos e o dentista, as escovações e as avaliações do PSE; registros com o mesmo nome ainda não ligados aparecem à parte), Cruzamento CELK e Dados cadastrais editáveis (equipe, responsável, telefone, endereço, CPF, CNS, prontuário).
- A base **Crianças do PSE** entra na análise estatística. Nome, CPF e contato ficam só no navegador e no backup completo; o backup analítico sai sem o PSE.
- Relatórios de atividades em grupo importados antes da versão 2.29 precisam ser importados de novo para entrar no cruzamento.

## Configurações

- **Geral**: salvamento no navegador e backup em arquivo (com a situação de cada um), denominadores de M1/B1 e M3/B4 com botão para editar, e "Sobre" (versões, regras e passo a passo).
- **Arquivos**: importação e a lista de arquivos agrupada por tipo, com o estado de cada um (em uso, somado ou substituído). "Conferir" abre a gaveta do arquivo: o que ele trouxe, onde entra no cálculo, avisos, linhas lidas e detalhes técnicos. O botão da lixeira exclui o arquivo: os dados dele saem de todos os cálculos e, se ele tinha substituído um arquivo do mesmo período, o anterior volta a valer.
- **Verificação**: primeiro o que precisa de ação, depois as informações dos arquivos, os limites das fontes e os testes internos.
- **Conferência por procedimento**: quanto de cada procedimento foi lido, excluído e validado no mês, e em que indicador entra, com exportação em CSV.

## Gestantes (2I)

- A lista vem do CSV de gestantes do Metabase e, opcionalmente, da lista "Gestante e Puérpera" do **Monitora APS**. **Cada novo arquivo é somado aos anteriores**:
  - A mesma gestante não duplica, e o dado mais recente atualiza o que mudou.
  - "Sim" em consulta odontológica não volta para "Não".
  - Quem não veio no arquivo novo é mantida.
- Do Monitora APS só se usam **Equipe**, **Usuária** e **Cons.Odonto**. A Usuária é o número do prontuário do CELK:
  - Quando bate com uma gestante já guardada, ela é vinculada, e "Cons.Odonto = Sim" conta como atendida.
  - Sem correspondência, ela entra como "Dados a completar".
  - Quem está em **Puerpério** não entra, e quem já estava na lista sai dela (de forma reversível).
- O relatório de produção **Procedimentos Detalhado** do CELK traz o paciente como "( código ) NOME". Esse código é o mesmo número do prontuário. Um atendimento da equipe de saúde bucal **entre a DUM e a DPP** (ou até o parto, se ele veio antes) conta a gestante como atendida. Sem DUM e sem DPP, o atendimento do CELK não conta: complete a data (filtro "Dados incompletos"). A atividade educativa em grupo não conta.
- Ao importar a produção (CSV ou PDF), o app guarda um **cadastro de pacientes** (código do CELK → nome). Com ele, o nome é preenchido automaticamente nas listas anonimizadas, como a do Monitora APS, e no cadastro manual de gestante ao digitar o prontuário. Esse cadastro vai no backup completo, mas não no analítico.
- Os dados completados à mão ficam guardados pelo número da Usuária. Se ela aparecer depois no CSV do Metabase, migram para esse registro sem sobrescrever o que o Metabase traz.

## Crianças

- Crianças de **0 a 12 anos** da área: CSVs do **Metabase** de crianças até 2 anos (desenvolvimento infantil e vacinação, juntados pelo prontuário), crianças atendidas no **CELK** nos últimos 2 anos e os alunos marcados em "Meus alunos" no **PSE**. Atividades coletivas não puxam crianças.
- Dos CSVs do Metabase o app guarda só o essencial: prontuário (Cd Usu Cadsus ou Cd Usu Cadsus Normalizado, com a vírgula de milhar corrigida), Dt Nascimento, Nm Usuario, Nm Mae (responsável), telefones, Ds Endereco e Bairro, Cd Equipe, Sg Sexo e Ts Atualizacao. Vacinas, puericultura e último atendimento na APS são ignorados.
- Subabas por idade (0 a 2, 3 a 5, 6 a 12); fila e cor do card iguais às da Classificação de Risco; bebês de até 2 anos sem atendimento odontológico aparecem com "Bebê sem 1ª consulta odontológica". Quem sai da lista do Metabase por fazer 2 anos continua na aba até os 12 anos.

## Idosos

- A lista vem do CSV de idosos do **Metabase** (formato atual): Cd Usu Cadsus (prontuário do CELK), Cd Equipe, Nr Idade Fim, Ts Atualizacao, Nm Usuario, Sg Sexo, Ds Endereco e os telefones (celular primeiro). As colunas de consulta médica, peso e vacina são ignoradas. Cada CSV se soma aos anteriores; o mais recente pelo Ts Atualizacao atualiza o que mudou, e quem não vier no último arquivo fica com o aviso "Não veio no último arquivo".
- O CSV no **formato antigo** (com Data Nascimento) só completa a data de nascimento (e o nome, endereço ou telefone que faltar) de quem já está na lista atual. Ninguém entra na lista por ele. O prontuário com vírgula de milhar ("428,561") é corrigido.
- Subabas: **Todos os idosos**, **ILPI** e **Acamados e restritos ao domicílio**. Fila: A contatar, Em contato, Agendado, Em tratamento e Em dia, com a mesma regra da Classificação de Risco (os registros valem nas duas). O percentual do topo conta quem está em tratamento ou em dia (atendimento nos últimos 2 anos).
- Cor do card = faixa da Classificação de Risco; a etiqueta mostra a etapa.
- ILPI: o **Asilo Irmão Joaquim** é reconhecido pela Av. Mauro Ramos, 901, com qualquer complemento. Endereços com ASILO, LAR, REPOUSO, ILPI ou CUIDADOS no complemento viram sugestão para confirmar (criar ILPI, juntar a uma existente ou "Não é"). Na gaveta dá para marcar ou tirar uma pessoa da ILPI.
- Situação na gaveta (Nenhuma, Acamado, Restrito ao domicílio): leva a pessoa para a subaba e vale como C05 automático na Classificação de Risco.
- Os idosos entram sempre na Classificação de Risco (origem "Idoso"), com a idade do Metabase quando não há data de nascimento.

## Condições de saúde

- Pessoas com **hipertensão** e **diabetes** (listas do Metabase) e com **imunossupressão** ou **deficiência** (marcadas pela equipe na gaveta, com o tipo como etiqueta: deficiência física, visual, auditiva, intelectual, psicossocial, TEA, múltipla ou outra; imunossupressão por HIV/aids, quimio ou radioterapia, transplante, imunossupressor ou outra).
- Qual lista é cada CSV sai das colunas: a de diabetes tem hemoglobina glicada (Fl Hba1c) e avaliação dos pés; a de hipertensão não tem. Só prontuário, nome, telefones, endereço, equipe, sexo e data de atualização são guardados. As listas não trazem idade.
- Subaba **Acamados e domiciliados** (qualquer idade). A situação é uma só por pessoa: marcar em Idosos, em Condições de saúde ou o C05 na Classificação de Risco vale nos três lugares.
- A gaveta tem Dados cadastrais editáveis (as correções valem em todas as abas).
- Tudo vale na Classificação de Risco (B04 diabetes, B05 hipertensão, B06 imunossupressão, B07 deficiência, C05 acamado ou domiciliado), e as pessoas das listas entram nela sempre. As etiquetas de condição aparecem também nos cards da Classificação de Risco, Idosos e Crianças.

## Classificação de Risco (busca ativa)

- Aplica o **Protocolo de Estratificação de Risco para o Acesso à Saúde Bucal** (CS Monte Serrat, v2.0) a todas as pessoas da área: cadastro de pacientes do CELK (quem aparece no Procedimentos Detalhado com atendimento nos últimos 2 anos), gestantes, alunos marcados em "Meus alunos" no PSE e pessoas incluídas à mão. A mesma pessoa é juntada pelo prontuário.
- Total = condição clínica mais grave (0 a 40) + formulário (0 a 12) + ciclo de vida e vulnerabilidade social (teto de 40). Sinal de alarme = Vermelho; dor aguda, abscesso e trauma recente ficam no mínimo em Laranja; outras agudas, lesão suspeita e consequência da cárie sem dor, no mínimo em Amarelo. Verde: 35 pontos ou mais; Azul: 15 a 34; Violeta: menos de 15.
- Automáticos: idade (pelo nascimento ou, sem ele, pela idade no atendimento do CELK), gestante ativa, nunca consultou (C18) e mais de 2 anos sem consulta (C11) pela produção do CELK, e C10 pelo endereço. A avaliação do PSE sugere a condição clínica (3 ou mais lesões cavitadas ou exodontia = A09a; 1 a 2 = A09b), que o dentista confirma ou troca. Os demais critérios são marcados à mão na gaveta, até haver importação do cadastro e o formulário de pedido de atendimento.
- **C10**: em Florianópolis não há microárea. Na subaba "Escala de risco" você escreve as ruas de alta vulnerabilidade (ou marca a área inteira); a comparação com o endereço ignora acento, número e o tipo do logradouro.
- Fila: A contatar, Em contato, Agendada, **Em tratamento** e **Em dia**, pelo CELK dos últimos 2 anos. Em dia: tratamento concluído nos últimos 2 anos (atendimentos até 12 meses depois do concluído são manutenção); volta para a busca ativa 2 anos depois do concluído. Em tratamento: 1ª consulta ou atendimento nos últimos 2 anos sem concluído depois; sem atendimento há mais de 6 meses aparece como "possível abandono". Ordem: faixa, total, pontos clínicos, tempo sem consulta e idade.
- Gaveta por pessoa: Classificação (conta aberta, critério por critério, com a origem), Histórico odontológico (atendimentos do CELK, atividades coletivas, avaliações do PSE, gestação e registros), Acompanhamento e Dados cadastrais.
- Subaba "Escala de risco": todos os critérios com pontos, nível de evidência, fonte do dado, pergunta do formulário e quantas pessoas têm cada um; ruas do C10; distribuição × meta da pilotagem; regras de cálculo.
- O backup analítico não leva os dados das pessoas da classificação (só a lista de ruas do C10).
- **Uma pessoa só:** cadastros com o mesmo prontuário, CPF ou CNS se juntam sozinhos; os parecidos (nascimento igual ou quase e nome parecido, com a % de semelhança) ficam em **Configurações › Cadastros duplicados** para unir ou marcar como pessoas diferentes. Uniões podem ser desfeitas.
- **CPF e CNS** nos Dados cadastrais de todas as gavetas (com dígito verificador); também vêm da Relação das Atividades em Grupo.
- **Critérios automáticos podem ser removidos** com motivo: ficam riscados, não somam e continuam removidos nas próximas importações.
- **Boletim Diário dos Atendimentos (CELK):** completa CNS, nascimento, sexo e telefone de quem já está no app e marca B04 a B09 pelos CIDs da lista, só quando o critério não está marcado. Quem não está no app não é guardado.
- Gestantes: a gaveta tem a aba Classificação de Risco, e os contatos da aba Gestantes e da Classificação de Risco formam um histórico só.

### Ruas e famílias

- Subaba da Classificação de Risco. Junta as pessoas da lista pela rua do endereço ("RUA, NÚMERO - COMPLEMENTO"). A comparação da rua ignora acento, maiúscula e o tipo do logradouro, como no C10.
- **Cor da rua pelos 20% mais graves:** contando da faixa mais grave (Vermelho → Violeta), a rua fica com a cor da faixa em que chega a 20% dos moradores. Quem mora em ILPI fica fora da conta.
- **Filtro de equipes:** uma, várias juntas ou todas. Ruas divididas entre equipes contam só as pessoas das equipes escolhidas.
- Clicar numa rua abre a **página da rua** (com "Voltar às ruas"): faixas, números da rua e os endereços pelo número da casa.
- **Família automática** = mesmo endereço (rua, número e complemento). Clicar na família abre a **gaveta da família**, onde dá para **separar** alguém numa família nova, **mover** para outra família do endereço e **juntar de volta** (com Desfazer). As separações ficam salvas, valem nas próximas importações e vão no backup completo.
- **Juntar com outra família** (gaveta da família): para quando o mesmo endereço vem escrito diferente ("RUA X, 300" e "RUA X, 300 - CASA", ou nomes de rua diferentes). Sugere famílias com o mesmo número na rua, o mesmo número em rua de nome parecido ou o mesmo sobrenome, e busca por sobrenome, nome, rua ou número em todas as equipes. As pessoas passam a contar no endereço da família escolhida, com "Desfazer" e, por pessoa, "Voltar ao endereço do cadastro". Fica salvo pela pessoa, então vale nas próximas importações. Na página da rua, endereços com o mesmo número ganham a etiqueta "Nº 50 em mais 3 endereços · confira" (a lista aparece ao passar o mouse).
- Aviso **"sobrenomes diferentes, confira"** quando alguém da família não divide nenhum sobrenome com os outros.
- **ILPI** entra como ILPI, com o nome, pelo mesmo reconhecimento da aba Idosos. Os residentes não viram família.
- **Etiquetas** na família (somadas) e ao lado do nome de cada pessoa: Gestante, Idoso 60+/70+/80+/90+, Acamado ou domiciliado, Hipertensão, Diabetes, Imunossupressão, Pessoa com deficiência, Bolsa Família (C01, automático pelo mapa do e-Gestor) e Analfabetismo ou baixa escolaridade (C03). Bolsa Família aparece na família quando qualquer pessoa da casa tem; na classificação, o C01 continua individual.
- Quem não tem endereço fica fora das ruas (o número aparece no quadro "Moradores").

## Bolsa Família

- Lê o **Mapa de Acompanhamento do Programa Bolsa Família** exportado do **e-Gestor** (Mapa de Famílias por Estabelecimento de Atenção à Saúde), em `.html` ou `.xls` (o e-Gestor salva a mesma tabela HTML com essa extensão). O botão Importar aceita esses arquivos.
- Do mapa saem: vigência, código e data do mapa; por família, o código familiar, o endereço (rua, número, complemento, bairro, CEP e zona), o telefone (ganha o DDD 48) e o profissional de referência; por pessoa, NIS, CNS, nome, nascimento e as marcas **(O)** acompanhamento obrigatório e **(G)** gestante (a gestante vem com as duas, "(O)(G)"). As colunas de acompanhamento (peso, estatura, vacinação, pré-natal, DUM) vêm em branco no mapa de coleta; se vierem preenchidas, são guardadas.
- **Só entra o CS Monte Serrat.** Família de outro estabelecimento fica de fora com aviso; mapa só de outra unidade não é importado.
- **Cada vigência é um arquivo.** O mapa da vigência mais recente é o que vale. Importar de novo a mesma vigência substitui o mapa anterior dela. Quem estava num mapa anterior e não veio no mais recente **saiu do programa**: perde o C01 automático, sai da fila e vai para a aba "Saíram do mapa"; se só estava no app por causa do mapa, sai também da Classificação de Risco.
- **Classificação de Risco:** todas as pessoas do mapa entram (origem "Bolsa Família") com **C01 automático** (C01i, de 6 pontos, até 5 anos). O C01 marcado à mão vale no lugar. Juntam com quem já está no app pelo CNS, pelo nome + nascimento iguais ou pelo prontuário do CELK com nome igual e idade no atendimento conferindo (regra do PSE).
- **C01 marcado à mão** em qualquer aba também traz a pessoa para a aba Bolsa Família (o mapa só traz mulheres e crianças), com a etiqueta "C01 marcado à mão".
- **Centro POP** (R. General Bittencourt, 239, em qualquer grafia, ou outro número da rua com o telefone do Centro POP): pessoa em situação de rua. Vai para a **Equipe 123** e ganha o **C16 automático** (situação de rua substitui renda, então o C01 fica riscado). Pode ser removido com motivo.
- Subabas:
  - **Pessoas:** porcentagem de quem está em tratamento ou em dia no CELK (últimos 2 anos), avisos de gestantes sem atendimento (e fora da lista do 2I) e de bebês sem 1ª consulta, fila por etapa (A contatar, Em contato, Agendadas, Em tratamento, Em dia, Saíram do mapa), filtros por público e por equipe. **A cor do cartão é a etapa do acompanhamento**; a faixa da Classificação de Risco vai como etiqueta com bolinha e pontos. O cartão abre a gaveta da Classificação de Risco, e os contatos valem lá também.
  - **Famílias:** uma por código familiar, com quantos foram atendidos e "Chamar a família" pelo WhatsApp.
  - **Panorama do mapa:** perfil (O, G), idade, tamanho da família, equipes pelo endereço, ruas parecidas para confirmar e os mapas importados.
- O WhatsApp só aparece para celular; telefone fixo aparece como "fixo".
- O backup analítico não leva o mapa (NIS, nomes e endereços).

## Equipes pelo endereço (todas as abas)

- A lista de ruas das equipes **120, 121, 122 e 123** do CS Monte Serrat define a equipe de cada pessoa **em todas as abas** (Gestantes, PSE, Crianças, Idosos, Condições de saúde, Classificação de Risco, Ruas e famílias e Bolsa Família).
- Ordem: **equipe corrigida à mão na gaveta** → **equipe pelo endereço** → equipe que veio no arquivo (Metabase, Monitora). Quando o endereço e o Metabase discordam, vale o endereço, e a Verificação mostra quantas pessoas estão assim. Deixar o campo Equipe com a equipe automática ao salvar a gaveta não vira correção à mão.
- A comparação da rua ignora acento, maiúscula, o tipo (Rua, Servidão, Travessa, Avenida, Beco, Vila), títulos (General, Professor, Doutor, Desembargador, Monsenhor, Major), "da/de/do", texto depois do nome e erros pequenos de digitação.
- Ruas divididas: General Rosinha (pares 120, ímpares 122), General Vieira da Rosa (pares 120, ímpares até 1075 na 122), Av. Mauro Ramos (123 e 121 por faixa de número), Clemente Rôvere (pares e ímpares a partir de 150 na 123). Faixa sem "pares" ou "ímpares" vale para a rua toda entre os dois números. Número fora da faixa ou sem número em rua dividida fica em "Sem equipe".
- Rua com nome parecido demais para juntar sozinha (por exemplo "Servidão Bento") aparece em Bolsa Família › Panorama do mapa como sugestão ("É a Servidão Tio Bento" ou "Não é"). Confirmando, a grafia vale para todo mundo com aquele endereço.
- Só vale para quem é do CS Monte Serrat: dado de outra unidade não recebe equipe por esta lista.
- **PSE:** a criança com endereço numa das 4 equipes, em qualquer lugar do app (correção sua, Crianças, Gestantes, Idosos, inclusão à mão ou mapa do Bolsa Família, ligada pelo prontuário, CPF, CNS ou nome + nascimento), já entra em **Meus alunos** com "pelo endereço". Se você desmarcar, ela não volta sozinha.

## Textos prontos

- Aba do menu **Ferramentas** com mensagens de WhatsApp (agendamento, remarcação, cancelamento, teleconsulta de gestantes), evoluções de prontuário (procedimentos, gestantes, crianças, creche e PSE), receitas e orientações.
- **Preencher** no topo: paciente, data, hora e dentista. Os textos usam `{nome}`, `{data}`, `{hora}`, `{dentista}` e `{saudacao}` (bom dia, boa tarde ou boa noite pelo relógio). Alguns cartões têm campos próprios (dente, cor da resina, anestésico, dentes erupcionados, local e data do PSE).
- **Copiar** leva o texto já preenchido, com os asteriscos de negrito do WhatsApp. Campo vazio vai como `[paciente]`, `[data]`… e o aviso mostra o que faltou.
- **Editar** qualquer texto (com "Voltar ao original") e **Novo texto** para criar os seus. As edições ficam em `state.textos`, salvas no navegador e no backup. Paciente, data e hora não são salvos.

## Leitor de Exames

Aba do menu **Ferramentas** (no celular, em **Mais**), trazida da aba Exames do chamada-monte-serrat (versão 3.61). Abre o exame de imagem baixado do portal [Meus Exames do STT](https://meus-exames-stt.hubrasil.gov.br/), como a radiografia panorâmica, e salva a imagem em JPG (ou PNG) em um clique, na resolução original.

- **Como usar:** baixe o exame no portal, arraste o arquivo `.zip` para a aba (do jeito que veio, sem descompactar) ou clique em **Escolher arquivo**, e depois em **Salvar como JPG**. O arquivo sai com o nome `NOME_PACIENTE_AAAA-MM-DD_MODALIDADE.jpg`, sem acentos. Com a aba aberta, um arquivo solto em qualquer ponto da página abre no leitor (e não na importação de relatórios).
- **Arquivos aceitos:** o `.zip` do STT (o visualizador Weasis que vem junto é ignorado; as imagens são achadas pelo "DICM" dentro do arquivo, não pela extensão), um ou mais `.dcm`, a pasta já descompactada e `.rar`.
- **Formatos de imagem:** JPEG 2000 (o do STT), JPEG Lossless, JPEG comum, RLE e DICOM sem compressão, de 8 a 16 bits, cinza ou colorido, com várias imagens ou quadros. JPEG-LS e HTJ2K mostram uma mensagem clara.
- **Contraste:** usa a janela gravada no exame (ou, se ela não servir, uma automática pelos percentis 1% e 99%). Brilho e contraste mudam pelas barras ou arrastando com o botão direito do mouse; a roda do mouse dá zoom e arrastar move. No celular, pinça dá zoom.
- **Cabeçalho na imagem salva:** por padrão o JPG sai com uma faixa preta em cima com o nome e os dados que o arquivo traz (CPF e CNS conferidos pelo dígito verificador, nascimento e idade, sexo, exame, data e hora, instituição, solicitante e nº do pedido). A opção no painel lateral salva a imagem pura, sem o cabeçalho.
- **Privacidade:** tudo acontece no navegador. Nenhum byte do exame vai para a internet, para o IndexedDB, para o estado do app ou para o backup. Ao clicar em **Fechar exame** ou sair da aba, o exame é apagado da memória. Para conferir, abra o DevTools (F12) › Network antes de abrir o exame: só aparecem leituras (GET) das bibliotecas em `assets/exames/`.
- **Aviso:** a imagem é para consulta e não substitui o visualizador diagnóstico. O aviso fica no painel lateral do leitor; a imagem salva não leva essa frase.

O código fica em `assets/exames/` (`leitor.js`, `leitor.css` e o worker `decodificador.js`, os mesmos arquivos do chamada com três mudanças anotadas no topo do `leitor.js`) e as bibliotecas em `assets/exames/vendor/` (versões e licenças em `LICENCAS.txt`). Elas só carregam quando precisam: dicom-parser (32 KB) ao abrir o primeiro exame, OpenJPEG em WebAssembly (316 KB) e jpeg-lossless (15 KB) só para exames nesses formatos, e node-unrar-js (249 KB) só para `.rar`. O `.zip` é aberto pelo próprio navegador.

- **Por que o `.rar` abre no worker:** a página do app tem uma política de segurança (CSP) sem `unsafe-eval`, que bloqueia o WebAssembly e o `eval` que o node-unrar-js usa. O worker carrega pelo próprio endereço e não herda a CSP da página. Se um dia o `render.yaml` passar a mandar uma CSP no cabeçalho de todos os arquivos, ela vale também para o worker, e o JPEG 2000 e o `.rar` deixam de abrir: o caminho `assets/exames/decodificador.js` precisaria ficar de fora dela.
- **Exames de teste têm dados reais de paciente:** guarde-os na pasta `exames-teste/` (fica fora do git pelo `.gitignore`, assim como `*.dcm` e `DICOMDIR`) e nunca os inclua em commit, teste ou captura de tela.

## Publicar no Render

1. Crie um repositório no GitHub e envie todo o conteúdo desta pasta para a raiz da branch `main`.
2. No Render, escolha **New > Blueprint** e conecte o repositório.
3. O arquivo `render.yaml` cria o site estático e publica automaticamente cada novo commit.

Também é possível escolher **New > Static Site** e usar:

- Build Command: `echo "Site estático pronto"`
- Publish Directory: `.`

## Publicar no GitHub Pages

1. Envie os arquivos para a branch `main`.
2. Abra **Settings > Pages** no repositório.
3. Em **Source**, selecione **GitHub Actions**.
4. O workflow incluído em `.github/workflows/pages.yml` fará a publicação.

## Rodar localmente

Não abra `index.html` diretamente por `file://`, porque navegadores podem bloquear os módulos usados na leitura dos PDFs. Na pasta do projeto, inicie um servidor HTTP:

```bash
python3 -m http.server 8080
```

Depois acesse `http://localhost:8080`.

## Estrutura

- `index.html`: interface principal.
- `assets/app.js`: importação, normalização, cálculos e navegação.
- `assets/app.css`: apresentação visual responsiva.
- `assets/exames/`: Leitor de Exames (aba Ferramentas), com as bibliotecas em `assets/exames/vendor/`.
- `assets/pdf.min.js` e `assets/pdf.worker.min.js`: leitor local de PDF (extensão `.js`, não `.mjs` — nem todo host estático serve `.mjs` com o Content-Type de JavaScript, e o navegador bloqueia a importação do módulo quando isso acontece).
- `render.yaml`: configuração do Render.
- `.github/workflows/pages.yml`: publicação automática no GitHub Pages.
