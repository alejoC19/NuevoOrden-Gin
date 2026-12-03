"""Parser CSV mínimo: separador , o ; (se detecta), comillas dobles, BOM."""


def parsear_csv(texto: str) -> list[list[str]]:
    t = texto.replace("\ufeff", "", 1) if texto.startswith("\ufeff") else texto
    primera = t.split("\n", 1)[0]
    sep = ";" if primera.count(";") > primera.count(",") else ","
    filas, fila, campo, comillas = [], [], "", False
    i = 0
    while i < len(t):
        ch = t[i]
        if comillas:
            if ch == '"' and t[i + 1:i + 2] == '"':
                campo += '"'; i += 1
            elif ch == '"':
                comillas = False
            else:
                campo += ch
        elif ch == '"':
            comillas = True
        elif ch == sep:
            fila.append(campo); campo = ""
        elif ch in "\r\n":
            if ch == "\r" and t[i + 1:i + 2] == "\n":
                i += 1
            fila.append(campo); campo = ""
            if any(c.strip() for c in fila):
                filas.append(fila)
            fila = []
        else:
            campo += ch
        i += 1
    fila.append(campo)
    if any(c.strip() for c in fila):
        filas.append(fila)
    return filas
