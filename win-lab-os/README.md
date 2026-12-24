# WinLabOS — Sistema basado en Windows para Auditorías y Laboratorio

Base modular y reproducible para construir una **ISO personalizada de Windows 10/11** orientada a **pentesting, auditoría de redes/web y proyectos técnicos** sobre **hardware físico**.

## Arquitectura del proyecto

```text
win-lab-os/
├── config/
│   ├── autounattend.xml     # Instalación desatendida (cuenta local, sin bloatware OOBE, lanza aprovisionamiento)
│   └── tools.json           # Catálogo declarativo de herramientas (Winget + WSL2 + estructura C:\Lab)
├── drivers/                 # Coloca aquí drivers (.inf) de tu PC física (Wi-Fi, Ethernet, NVMe, chipset)
├── iso/                     # Coloca aquí la ISO oficial de Windows; aquí se guarda WinLabOS.iso
└── scripts/
    ├── build-iso.ps1        # Construye la ISO booteable con DISM + oscdimg
    ├── first-logon.ps1      # Aprovisiona herramientas y WSL2 en el primer inicio
    └── hardening-lab.ps1    # Ajustes de sistema para laboratorio en hardware físico
```

---

## Requisitos previos (en la PC donde compilas la ISO)

1. **ISO oficial de Windows 11 Pro o Windows 10/11 Enterprise LTSC** (64-bit) descargada desde Microsoft.
   - Guárdala dentro de `win-lab-os\iso\`.
2. **Windows ADK (Deployment Tools)** para contar con `oscdimg.exe`:
   ```powershell
   winget install Microsoft.WindowsADK
   ```
   *(Durante el asistente, asegúrate de marcar **Deployment Tools**).*
3. **PowerShell ejecutado como Administrador** y al menos **25 GB libres** en `C:\`.

---

## Paso a paso para construir tu ISO

### 1. Personaliza tu configuración antes de compilar
- Edita `config/autounattend.xml`:
  - Cambia el usuario (`labadmin`), contraseña (`WinLab2026!`), nombre del equipo (`WINLAB-OS`), idioma y zona horaria según tus preferencias.
  - **Nota de seguridad:** el particionado de disco se dejó **interactivo** a propósito para que nunca borre por error otro disco en tu hardware físico.
- Edita `config/tools.json`:
  - Agrega o quita paquetes de `winget` según las herramientas que necesites.
- *(Opcional pero muy recomendado para hardware físico)*:
  - Si tienes drivers de tu laptop/PC destino (Wi-Fi, LAN, Intel VMD/NVMe), extráelos (archivos `.inf`) dentro de `drivers/`. `build-iso.ps1` los inyectará automáticamente con DISM.

### 2. Consulta los índices de edición de tu ISO oficial
Abre PowerShell **como Administrador** en `win-lab-os\scripts\`:
```powershell
.\build-iso.ps1 -SourceIso "..\iso\TU_WINDOWS_OFICIAL.iso" -ListEditionsOnly
```
Anota el número `Index` de la edición que quieres usar (por ejemplo, `Windows 11 Pro` suele ser el índice `6`).

### 3. Compila tu ISO personalizada
```powershell
.\build-iso.ps1 -SourceIso "..\iso\TU_WINDOWS_OFICIAL.iso" -ImageIndex 6 -OutputIso "..\iso\WinLabOS.iso"
```

### 4. Prueba antes de llevarlo a hardware físico
1. **Prueba en VM primero** (Hyper-V, VirtualBox o VMware) para confirmar que `autounattend.xml` y `first-logon.ps1` corren sin errores.
2. **Prepara el USB booteable** con [Ventoy](https://www.ventoy.net/) (recomendado: solo copias el `.iso` al USB) o [Rufus](https://rufus.ie/).
3. **Instala en tu PC/laptop dedicada**, reinicia cuando termine `first-logon.ps1` y activa Kali Linux en WSL2:
   ```powershell
   wsl --install -d kali-linux
   ```

---

## Buenas prácticas para laboratorio en hardware físico

- **No desactives Windows Defender globalmente** en un equipo físico que se conecta a redes reales. Si necesitas guardar binarios de auditoría sin falsos positivos, usa únicamente la carpeta aislada `C:\Lab\Tools` ejecutando:
  ```powershell
  C:\WinLabOS\scripts\hardening-lab.ps1 -AddToolsDefenderExclusion
  ```
- **Aisla tus pruebas**: usa **WSL2** para herramientas Linux y **Hyper-V / VirtualBox** (guardando tus VMs en `C:\Lab\VMs`) para entornos vulnerables locales (DVWA, Juice Shop, Active Directory labs).
- **Cifrado de disco**: al ser hardware físico de auditorías, activa **BitLocker** una vez instalado para proteger reportes y evidencias de clientes/proyectos.
