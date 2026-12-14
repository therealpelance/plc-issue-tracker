"""Export program and routine names from a Logix Designer .ACD file.

This runs only on a Windows computer where the Logix Designer SDK Python
client is installed. IssueHub starts it and reads the .L5X file it writes.
"""

import asyncio
import inspect
import os
import sys


def explain(exc):
    text = str(exc).strip() or exc.__class__.__name__
    lower = text.lower()
    if (
        "53204" in text
        or "connection refused" in lower
        or "failed to connect" in lower
        or "actively refused" in lower
    ):
        return (
            "The Logix Designer SDK service is not running. "
            "Start LDSDKService, then try again."
        )
    if "license" in lower or "activation" in lower:
        return (
            "The Logix Designer SDK license was not found. "
            "Check FactoryTalk Activation, then try again."
        )
    if "not supported" in lower and "version" in lower:
        return (
            "This Logix project is older than version 31. "
            "Convert it in Studio 5000, then try again."
        )
    if "being used" in lower or "in use" in lower or "already open" in lower:
        return (
            "That Logix project is open somewhere else. "
            "Close it in Studio 5000, then try again."
        )
    return text


def load_logger():
    candidates = (
        "logix_designer_sdk",
        "logix_designer_sdk.logix_project",
        "logix_designer_sdk.events",
    )
    for module_name in candidates:
        try:
            module = __import__(module_name, fromlist=["StdOutEventLogger"])
        except Exception:
            continue
        logger = getattr(module, "StdOutEventLogger", None)
        if logger is not None:
            return logger
    return None


async def call(method, *args, **kwargs):
    result = method(*args, **kwargs)
    if inspect.isawaitable(result):
        return await result
    return result


async def open_project(path):
    from logix_designer_sdk.logix_project import LogixProject

    logger = load_logger()
    if logger is None:
        return await LogixProject.open_logix_project(path)
    return await LogixProject.open_logix_project(path, logger())


async def export_l5x(project, dest):
    partial = getattr(project, "partial_export_to_xml_file", None)
    if callable(partial):
        try:
            await call(partial, "Controller/Programs/Program", dest)
            if os.path.isfile(dest) and os.path.getsize(dest) > 0:
                return
        except Exception:
            if os.path.exists(dest):
                os.remove(dest)
    save_as = getattr(project, "save_as", None)
    if not callable(save_as):
        raise RuntimeError(
            "This Logix Designer SDK does not provide a way to export the project."
        )
    signature = inspect.signature(save_as)
    kwargs = {}
    if "overwrite" in signature.parameters:
        kwargs["overwrite"] = True
    if "detailed_l5x" in signature.parameters:
        kwargs["detailed_l5x"] = False
    if kwargs:
        await call(save_as, dest, **kwargs)
        return
    count = len(signature.parameters)
    if count >= 3:
        await call(save_as, dest, True, False)
    elif count >= 2:
        await call(save_as, dest, True)
    else:
        await call(save_as, dest)


async def close_project(project):
    for name in ("close", "aclose", "dispose"):
        method = getattr(project, name, None)
        if callable(method):
            await call(method)
            return


async def main(acd_path, dest):
    project = await open_project(acd_path)
    try:
        await export_l5x(project, dest)
    finally:
        try:
            await close_project(project)
        except Exception:
            pass
    if not os.path.isfile(dest) or os.path.getsize(dest) == 0:
        raise RuntimeError("The Logix project exported no program data.")


if __name__ == "__main__":
    try:
        if len(sys.argv) != 3:
            raise RuntimeError("The Logix import was started without a project file.")
        asyncio.run(main(sys.argv[1], sys.argv[2]))
    except ModuleNotFoundError:
        print(
            "The Logix Designer SDK Python client is not installed for this Python. "
            "Install the SDK, then install its Python package.",
            file=sys.stderr,
        )
        sys.exit(2)
    except Exception as exc:
        print(explain(exc), file=sys.stderr)
        sys.exit(1)
